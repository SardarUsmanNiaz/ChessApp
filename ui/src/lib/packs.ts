// Ready-made repertoires: enough to reach a good middlegame against what people really play.
// After changing any, run `node scripts/check-lessons.mjs`.
import type { Side } from './types'

export interface PackLine { name: string; moves: string; idea: string }
export interface Pack { id: string; name: string; side: Side; against: string; about: string; lines: PackLine[] }

export const PACKS: Pack[] = [
  { id: 'london', name: 'London System', side: 'white', against: 'Everything', about: 'The same sturdy setup every game. Little to memorise, hard to break.', lines: [
    { name: 'London, main line', moves: 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 e6 Ngf3 Bd6 Bg3 O-O Bd3', idea: 'Bishop out before e3, a pyramid of pawns, and a knight heading for e5.' },
    { name: 'London, quick …Bd6', moves: 'd4 d5 Bf4 e6 e3 Bd6 Bg3 Nf6 Nf3 O-O Bd3 c5 c3', idea: 'Step back to g3. If Black takes there, the open h-file is yours.' },
    { name: 'London, …Qb6', moves: 'd4 d5 Bf4 c5 e3 Nc6 c3 Qb6 Qb3 c4 Qc2', idea: 'Meet the attack on b2 with your own queen. When Black pushes on, your centre is safe.' },
    { name: 'London, …Bf5', moves: 'd4 d5 Bf4 Bf5 e3 e6 Nf3 Bd6 Bg3 Nf6 c4', idea: 'Black copies you. Strike in the centre with c4 before it gets comfortable.' },
    { name: 'London against …g6', moves: 'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O Be2 d6 h3', idea: 'Give the bishop a hole on h2, so that a knight cannot chase it off the board.' },
    { name: 'London, early …c5', moves: 'd4 Nf6 Bf4 c5 e3 Qb6 Nc3', idea: 'Leave b2 alone. If the queen takes it, your knight jumps to b5.' },
  ] },
  { id: 'italian', name: 'Italian Game', side: 'white', against: 'Everything', about: 'Open with the king’s pawn, develop fast and aim at f7. The classic way to learn attacking.', lines: [
    { name: 'Italian, main line', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1', idea: 'Prepare d4 without hurry. Everything is protected and your king is safe.' },
    { name: 'Two Knights', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O Re1 d6 a4', idea: 'Guard e4 first. Then a4 gains space and keeps the bishop’s retreat open.' },
    { name: 'Petrov', moves: 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3', idea: 'Take, step back, then win time against the knight on e4.' },
    { name: 'Philidor', moves: 'e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6 Nc3', idea: 'More space and quicker pieces. Simple and good.' },
    { name: 'Sicilian with …d5', moves: 'e4 c5 c3 d5 exd5 Qxd5 d4 Nf6 Nf3', idea: 'Play c3 to build a full centre and skip most Sicilian theory.' },
    { name: 'Sicilian with …Nf6', moves: 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3', idea: 'Chase the knight, then take back on d4 when it suits you.' },
    { name: 'French, exchange', moves: 'e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3', idea: 'Trade in the centre and play for quick development on open lines.' },
    { name: 'Caro-Kann, exchange', moves: 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4', idea: 'Your bishop takes the square that Black’s wants.' },
    { name: 'Scandinavian', moves: 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3', idea: 'Hit the queen, take the centre, and stay a move ahead.' },
  ] },
  { id: 'queens-gambit', name: 'Queen’s Gambit', side: 'white', against: 'Everything', about: 'Offer a wing pawn to own the centre. Rich, positional, and good at every level.', lines: [
    { name: 'Declined, exchange', moves: 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 O-O Bd3', idea: 'Fix the pawns, then attack on the queenside or build with e4.' },
    { name: 'Accepted', moves: 'd4 d5 c4 dxc4 e3 Nf6 Bxc4 e6 Nf3 c5 O-O', idea: 'You get the pawn back at once, with a lead in development.' },
    { name: 'Slav', moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3', idea: 'Stop …b5 with a4, then collect the pawn.' },
    { name: 'Semi-Slav', moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7 Bd3', idea: 'Solid development, with e4 to follow.' },
    { name: 'King’s Indian', moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2', idea: 'Take the whole centre. Black will hit it with …e5; you are ready.' },
    { name: 'Nimzo-Indian', moves: 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3', idea: 'Let Black have the pin. Develop, castle, then question the bishop.' },
    { name: 'Benoni', moves: 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4', idea: 'Your pawn on d5 takes a lot of space. Support it and push e5 later.' },
  ] },
  { id: 'caro-kann', name: 'Caro-Kann', side: 'black', against: '1. e4', about: 'A solid wall, and the bishop gets out before the door closes.', lines: [
    { name: 'Caro-Kann, advance', moves: 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5', idea: 'Bishop out first, then attack the base of White’s pawns with …c5.' },
    { name: 'Caro-Kann, classical', moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7', idea: 'Make a hole for the bishop, then develop calmly.' },
    { name: 'Caro-Kann, exchange', moves: 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4 Bg4', idea: 'Your light bishop comes out with no trouble. That is the whole battle here.' },
    { name: 'Caro-Kann, Panov', moves: 'e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6 Nf3 Bb4', idea: 'White will be left with a lone pawn on d4. Block it and attack it.' },
    { name: 'Caro-Kann, two knights', moves: 'e4 c6 Nc3 d5 Nf3 Bg4 h3 Bxf3 Qxf3 e6', idea: 'Give up the bishop, get a rock-solid position.' },
    { name: 'Caro-Kann, fantasy', moves: 'e4 c6 d4 d5 f3 e6 Nc3 Bb4', idea: 'White weakened the king’s cover. Keep the centre closed and develop.' },
  ] },
  { id: 'open-game', name: 'Answer e4 with e5', side: 'black', against: '1. e4', about: 'Meet White head on. The best school for tactics.', lines: [
    { name: 'Italian as Black', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 c3 d6 O-O O-O', idea: 'Mirror White’s development. Nothing hangs.' },
    { name: 'The Ng5 attack', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6', idea: 'Block the bishop with …d5, then chase it. You give a pawn for fast play.' },
    { name: 'Spanish as Black', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6', idea: 'Push the bishop back, castle next, and you hold the centre.' },
    { name: 'Scotch as Black', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7', idea: 'Pin the e-pawn to its king. It looks odd and works well.' },
    { name: 'Vienna Gambit as Black', moves: 'e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4', idea: 'Never take on f4 here. Hit back in the centre.' },
    { name: 'King’s Gambit as Black', moves: 'e4 e5 f4 exf4 Nf3 d5 exd5 Nf6', idea: 'Take the pawn, then open the centre while White’s king is bare.' },
    { name: 'Early queen as Black', moves: 'e4 e5 Qh5 Nc6 Bc4 g6 Qf3 Nf6', idea: 'Guard, push the queen back, block. White has wasted time.' },
  ] },
  { id: 'qgd', name: 'Queen’s Gambit Declined', side: 'black', against: '1. d4', about: 'Hold the centre with pawns and castle early. World champions have trusted it for a century.', lines: [
    { name: 'Declined, main line', moves: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7', idea: 'Unpin with …Be7, castle, then free yourself with …c5 or …dxc4.' },
    { name: 'Declined, exchange as Black', moves: 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 c6 Bd3 O-O', idea: 'Your light bishop is free now. Support d5 and use the half-open e-file.' },
    { name: 'Catalan', moves: 'd4 d5 c4 e6 Nf3 Nf6 g3 Be7 Bg2 O-O O-O dxc4', idea: 'Take on c4 when White must spend time getting the pawn back.' },
    { name: 'London as Black', moves: 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 e6 Ngf3 Bd6', idea: 'Challenge the London bishop directly, and put pressure on d4.' },
    { name: 'Colle as Black', moves: 'd4 d5 Nf3 Nf6 e3 e6 Bd3 c5 c3 Nc6', idea: 'Free, easy development. You have no problems to solve.' },
  ] },
  { id: 'kings-indian', name: 'King’s Indian', side: 'black', against: '1. d4', about: 'Let White build a big centre, then tear it down. For players who like to attack.', lines: [
    { name: 'King’s Indian, classical', moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7', idea: 'When the centre locks, push …f5 and go for the king.' },
    { name: 'King’s Indian, Sämisch', moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3 O-O Be3 e5', idea: 'White’s pawn on f3 takes the best square from its own knight.' },
    { name: 'King’s Indian, fianchetto', moves: 'd4 Nf6 c4 g6 Nf3 Bg7 g3 O-O Bg2 d6 O-O Nc6', idea: 'Develop towards the centre and prepare …a6 and …b5, or …e5.' },
    { name: 'King’s Indian, four pawns', moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f4 O-O Nf3 c5 d5 e6', idea: 'White has pushed too far. Open lines before the pieces catch up.' },
    { name: 'King’s Indian against the London', moves: 'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 d6 Be2 O-O h3 c5', idea: 'The bishop on f4 does not stop you. Hit d4 and open your long diagonal.' },
  ] },
]
