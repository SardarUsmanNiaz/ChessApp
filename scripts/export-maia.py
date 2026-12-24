"""Convert the released Maia-2 weights (MIT, CSSLab) to ONNX for the app.

Run in a throwaway environment with: torch (cpu), maia2, onnx, onnxruntime.
Usage: python export-maia.py <work-dir> <output-dir> <fixture.json>

The weights are checksum-verified by the maia2 package. The export is compared with
the original network before anything is written to the output directory.
"""
import json
import pathlib
import shutil
import sys

import chess
import numpy as np
import onnxruntime as ort
import torch
from maia2 import inference, model

work, out, fixture = (pathlib.Path(p).resolve() for p in sys.argv[1:4])
FENS = [
    chess.STARTING_FEN,
    "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
    "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR b KQkq - 3 3",
    "r3k2r/ppp2ppp/2n1bn2/2bpp3/4P3/2PP1N2/PP1NBPPP/R1BQK2R w KQkq - 0 8",
    "8/P5k1/8/8/8/6K1/7p/8 b - - 0 1",
    "rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3",
]
RATINGS = [(1000, 1000), (1500, 1500), (2100, 1300)]


class PolicyAndValue(torch.nn.Module):
    def __init__(self, net):
        super().__init__()
        self.net = net

    def forward(self, board, rating, opponent):
        policy, _, value = self.net(board, rating, opponent)
        return policy, (value / 2 + 0.5).clamp(0, 1)


net = model.from_pretrained(type="rapid", device="cpu", save_root=str(work / "weights")).eval()
prepared = inference.prepare()
moves, elos, _ = prepared
wrapped = PolicyAndValue(net).eval()
example = (torch.zeros(2, 18, 8, 8), torch.tensor([3, 4]), torch.tensor([5, 6]))
path = work / "maia2-rapid.onnx"
batch = {0: "batch"}
names = ["board", "rating", "opponent", "policy", "value"]
torch.onnx.export(wrapped, example, str(path), input_names=names[:3], output_names=names[3:],
                  dynamic_axes={n: batch for n in names}, opset_version=17, dynamo=False)

session = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
cases, worst = [], 0.0
for fen in FENS:
    for own, other in RATINGS:
        board, a, b, _ = inference.preprocessing(fen, own, other, elos, moves)
        with torch.no_grad():
            want = wrapped(board[None], torch.tensor([a]), torch.tensor([b]))
        got = session.run(None, {"board": board[None].numpy(), "rating": np.array([a]), "opponent": np.array([b])})
        worst = max(worst, *(float(np.abs(g - w.numpy()).max()) for g, w in zip(got, want)))
        probabilities, white_score = inference.inference_each(net, prepared, fen, own, other)
        top = dict(list(probabilities.items())[:6])
        cases.append({"fen": fen, "rating": own, "opponent": other, "top": top, "whiteScore": white_score})
print(f"largest difference from the original network: {worst:.2e}")
assert worst < 1e-3, "the ONNX export does not match the original network"

out.mkdir(parents=True, exist_ok=True)
shutil.copy(path, out / path.name)
fixture.parent.mkdir(parents=True, exist_ok=True)
fixture.write_text(json.dumps({"moves": len(moves), "cases": cases}, indent=1), encoding="utf-8", newline="\n")
print(f"wrote {path.name}: {path.stat().st_size / 1e6:.0f} MB, {len(moves)} moves, {len(cases)} reference cases")
