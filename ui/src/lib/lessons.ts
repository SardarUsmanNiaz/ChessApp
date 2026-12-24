// Lessons played out on the board. After changing any, run `node scripts/check-lessons.mjs`:
// it plays through every answer and has Stockfish confirm that nothing false is taught.

export interface Step {
  /** Where it starts: a position, or the moves that reach it from the start of a game. */
  fen?: string
  moves?: string
  say: string
  /** Arrows such as "e2e4", or rings such as "f7". */
  show?: string[]
  /** The player's moves and the replies in between. Steps without one are only read. */
  line?: string[]
  /** Other first moves that are just as right. */
  also?: string[]
  /** What to say about tempting moves that fail. */
  wrong?: Record<string, string>
  right?: string
}
export interface Lesson {
  id: string
  name: string
  about: string
  steps: Step[]
  /** Puzzles on the same idea to finish with. */
  practice?: { theme: string; from: number; count: number }
  /** An ending to play out afterwards. */
  drill?: string
}
export interface Course { id: string; name: string; about: string; lessons: Lesson[] }

export const COURSES: Course[] = [
  { id: 'safety', name: 'Stop losing pieces', about: 'The habits that win more games than any opening.', lessons: [
    { id: 'safe', name: 'Is it safe?', about: 'Look for defenders before you take.', steps: [
      { fen: '4k3/8/2p5/3p4/8/2N5/8/4K3 w - - 0 1', show: ['c6d5'], say: 'Your knight could take the pawn on d5. But look at c6: that pawn would take back. You would give a knight, worth 3, for a pawn, worth 1.' },
      { fen: '4k3/2p5/8/3p3r/8/2N3B1/8/4K3 w - - 0 1', say: 'Two black pawns can be taken. One is guarded, one is free. Take the free one.', line: ['Bxc7'], wrong: { Nxd5: 'The rook on h5 guards that pawn along the rank.' }, right: 'Nothing guards c7. The other pawn had a rook looking after it from far away. Defenders often stand at a distance.' },
      { fen: '4k3/8/8/2p5/1p6/2N2N2/8/4K3 w - - 0 1', say: 'Now something of yours is attacked. Find it, and move it to safety.', line: ['Nd5'], also: ['Ne4', 'Nb5', 'Na4', 'Nd1', 'Nb1', 'Ne2', 'Na2'], right: 'The pawn on b4 was about to take a knight. Check for this after every move your opponent makes.' },
    ], practice: { theme: 'hangingPiece', from: 450, count: 4 } },
    { id: 'count', name: 'Count before you capture', about: 'Attackers against defenders.', steps: [
      { fen: '3rk3/8/8/3p4/8/1B6/3R4/3R2K1 w - - 0 1', show: ['b3d5', 'd2d5', 'd8d5'], say: 'Count who attacks d5: the bishop, and two rooks in line. That is three. Black has one defender. More attackers than defenders usually means you can take.' },
      { fen: '3rk3/8/8/3p4/8/1B6/3R4/3R2K1 w - - 0 1', say: 'Take the pawn, and start with your least valuable piece.', line: ['Bxd5'], wrong: { Rxd5: 'It works, but you put a rook in danger where a bishop would do.' }, right: 'If Black takes the bishop, you win a rook for it. Going in with the cheapest piece keeps the losses small.' },
      { fen: '3qk3/8/2p5/3p4/8/8/3Q4/3RK3 w - - 0 1', show: ['c6d5', 'd8d5'], say: 'Here you attack d5 twice and Black guards it twice. And the first to go in would be your queen. Leave it alone: attackers must outnumber defenders.' },
    ], practice: { theme: 'hangingPiece', from: 650, count: 4 } },
    { id: 'forcing', name: 'Checks, captures, threats', about: 'The same three questions on every move.', steps: [
      { fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', say: 'First question: which checks do I have? Look at every one, even the silly ones.', line: ['Rd8#'], right: 'Checkmate. You only find these if you look at checks every single time.' },
      { fen: '3q2k1/5pp1/7p/6B1/8/8/5PPP/6K1 w - - 0 1', say: 'No useful check now. Second question: which captures do I have?', line: ['Bxd8'], right: 'A whole queen. Your own bishop was attacked too, so there was no time to lose.' },
      { fen: 'r5k1/5pp1/7p/8/8/5B2/5PPP/6K1 w - - 0 1', say: 'And captures again. Look along the whole diagonal.', line: ['Bxa8'], right: 'Long diagonals hide pieces in corners. Trace each line to its end.' },
    ], practice: { theme: 'mateIn1', from: 450, count: 5 } },
    { id: 'attacked', name: 'When they attack you', about: 'Take it, block it, or move away.', steps: [
      { fen: '4k3/8/8/8/3P1b2/8/4N3/2R1K3 w - - 0 1', say: 'The bishop attacks your rook. The best answer to an attacker is often to take it.', line: ['Nxf4'], right: 'Problem solved, and a bishop for nothing.' },
      { fen: '4k3/pp6/8/6b1/8/2P5/PP6/2R1K3 w - - 0 1', say: 'This time nothing can take the bishop. Guarding the rook does not help: a rook is worth 5, a bishop 3. So move it.', line: ['Rd1'], also: ['Rc2', 'Rb1', 'Ra1'], right: 'Protecting only works when the attacker is worth as much as what it attacks.' },
    ], practice: { theme: 'defensiveMove', from: 650, count: 3 } },
  ] },
  { id: 'opening', name: 'Start the game well', about: 'Three jobs, and the traps along the way.', lessons: [
    { id: 'centre', name: 'Three jobs in the opening', about: 'Centre, pieces, king.', steps: [
      { moves: '', say: 'You have three jobs: take space in the centre, bring out your pieces, and make your king safe. Start with a pawn in the centre.', line: ['e4'], also: ['d4'], right: 'It takes space and lets a bishop and the queen out.' },
      { moves: 'e4 e5', say: 'Bring out a piece. Best is one that attacks something at the same time.', line: ['Nf3'], also: ['Nc3', 'Bc4'], right: 'The knight on f3 hits the pawn on e5, so Black has to react.' },
      { moves: 'e4 e5 Nf3 Nc6', say: 'Another piece, please. Your king will want to castle on the short side, so clear the way.', line: ['Bc4'], also: ['Bb5', 'Be2', 'Bd3'], right: 'Knight and bishop are out. Two squares next to your king are now free.' },
      { moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5', say: 'Third job.', line: ['O-O'], right: 'Four moves, all three jobs begun. Play like this and you will leave most openings in good shape without knowing any theory.' },
    ] },
    { id: 'scholar', name: 'Stop the four-move checkmate', about: 'It only works on people who do not know it.', steps: [
      { moves: 'e4 e5 Bc4 Nc6 Qh5', show: ['h5f7', 'c4f7'], say: 'The queen and bishop both aim at f7. If you ignore it, Qxf7 is mate. Which move stops it?', line: ['g6'], also: ['Qe7', 'Qf6'], wrong: { Nf6: 'It attacks the queen, but Qxf7 is checkmate first.' }, right: 'The queen has to leave, and you have not lost anything.' },
      { moves: 'e4 e5 Bc4 Nc6 Qh5 g6 Qf3', show: ['f3f7'], say: 'White tries again on the same square. Block the way with a useful move.', line: ['Nf6'], also: ['Qf6', 'Qe7'], right: 'The knight blocks the queen and comes into play. White’s queen will be chased again soon, and you are already ahead in development.' },
    ], practice: { theme: 'attackingF2F7', from: 480, count: 4 } },
    { id: 'early-queen', name: 'Punish an early queen', about: 'Every attack on her is a free move.', steps: [
      { moves: 'e4 e5 Qh5', show: ['h5e5'], say: 'The queen attacks e5. Guard the pawn, and bring a piece out while you do it.', line: ['Nc6'], also: ['Nf6'], wrong: { g6: 'That loses the pawn with check, and then the rook on h8.' }, right: 'One move, two jobs done.' },
      { moves: 'e4 d5 exd5 Qxd5', say: 'Black took back with the queen. Bring out a piece and make her move again.', line: ['Nc3'], right: 'You develop for free while Black uses another move on the queen. That is why she usually stays home early on.' },
    ] },
    { id: 'weak-f7', name: 'The weakest square', about: 'Only the king guards f7.', steps: [
      { moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5', show: ['g5f7', 'c4f7'], say: 'Two pieces attack f7 and only your king guards it. You cannot add a defender, so cut one attacker off.', line: ['d5'], right: 'The pawn closes the bishop’s diagonal and opens lines for your own pieces.' },
      { moves: 'e4 e5 Nf3 f6', say: 'Now you are White. Black guarded e5 with the f-pawn, which opens the road to the king. Break in.', line: ['Nxe5', 'fxe5', 'Qh5+', 'Ke7', 'Qxe5+', 'Kf7', 'Bc4+'], right: 'The knight was bait. With the f-pawn gone the king has no cover at all. Leave your f-pawn alone early in the game.' },
    ], practice: { theme: 'attackingF2F7', from: 700, count: 3 } },
    { id: 'castle', name: 'A king in the centre', about: 'Why open files and kings do not mix.', steps: [
      { moves: 'e4 e5 Nf3 Nf6 Nxe5 Nxe4 Qe2 Nf6', show: ['e2e8'], say: 'Your queen, your knight and the black king share one file. When the knight moves, it is check. So where should it go?', line: ['Nc6+'], right: 'Whatever Black does about the check, you take the queen on d8. A castled king would have been in no danger.' },
    ], practice: { theme: 'exposedKing', from: 750, count: 3 } },
  ] },
  { id: 'finish', name: 'Finish the game', about: 'Turn a won position into a win.', lessons: [
    { id: 'ladder', name: 'The ladder', about: 'Two rooks, one step at a time.', steps: [
      { fen: '8/8/8/4k3/7R/8/R7/6K1 w - - 0 1', show: ['h4a4'], say: 'One rook holds a rank, and the king cannot cross it. The other gives check from the next rank. Then they swap jobs, climbing like feet on a ladder.' },
      { fen: '7k/8/8/8/8/8/R7/1R4K1 w - - 0 1', say: 'The king is on its last rank. Close the one below it, then finish.', line: ['Ra7', 'Kg8', 'Rb8#'], also: ['Rb7'], wrong: { 'Ra8+': 'Check too soon: the king walks up to the seventh rank.', 'Rb8+': 'Check too soon: the king walks up to the seventh rank.' }, right: 'Close the door first, then give check.' },
    ], practice: { theme: 'mateIn1', from: 600, count: 3 } },
    { id: 'queen-mate', name: 'Queen and king', about: 'And how not to spoil it with stalemate.', steps: [
      { fen: '4k3/8/4K3/8/8/8/8/Q7 w - - 0 1', say: 'Your king takes away the way forward. Finish it.', line: ['Qa8#'], also: ['Qh8#'], right: 'Kings face to face, queen on the edge. This is the picture to aim for.' },
      { fen: '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', say: 'One move mates here, and one throws the win away. Be careful.', line: ['Qg7#'], wrong: { Qg6: 'That is stalemate: the king is not attacked and cannot move, so it is a draw.' }, right: 'Guarded by your king, she cannot be taken. When their king is alone, always ask: can it still move?' },
    ], drill: 'queen' },
    { id: 'back-rank', name: 'The back rank', about: 'A king shut in by its own pawns.', steps: [
      { fen: '3r2k1/5ppp/8/8/8/8/3R1PPP/3R2K1 w - - 0 1', say: 'The three pawns that protect Black’s king also lock it in. Only the rook guards the back rank.', line: ['Rxd8#'], right: 'No way up, no way out.' },
      { fen: '3r2k1/5ppp/8/8/8/8/1R3PPP/6K1 w - - 0 1', show: ['d8d1'], say: 'Now it is your king that is locked in, and Rd1 would be mate. Give it some air.', line: ['h3'], also: ['g3', 'h4', 'g4', 'f3', 'f4', 'Kf1'], wrong: { Rb8: 'Black simply takes the rook.' }, right: 'A quiet pawn move ends the danger for good. When you have a spare moment, make it.' },
    ], practice: { theme: 'backRankMate', from: 480, count: 5 } },
  ] },
  { id: 'tactics', name: 'Tactics you will use every game', about: 'Five ways to win material.', lessons: [
    { id: 'fork', name: 'The fork', about: 'One piece, two targets.', steps: [
      { fen: 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', say: 'Find the square where your knight attacks the king and the rook together.', line: ['Nc7+', 'Kd7', 'Nxa8'], right: 'The king had to move, so the rook was lost. A fork with check leaves no time to save the other piece.' },
      { fen: '4k3/8/8/2n1b3/8/3PP3/8/4K3 w - - 0 1', say: 'Any piece can fork, even the smallest.', line: ['d4'], right: 'Two pieces attacked at once, and the pawn is guarded. One of them is yours.' },
    ], practice: { theme: 'fork', from: 540, count: 5 } },
    { id: 'pin', name: 'The pin', about: 'It cannot move, so attack it.', steps: [
      { fen: '4k3/4n3/8/8/8/8/5PPP/R5K1 w - - 0 1', say: 'The knight stands in front of its king. Put a rook on the same line.', line: ['Re1'], right: 'The knight is frozen: moving it would leave the king in check.' },
      { fen: '4k3/4n3/8/3P4/8/8/5PPP/4R1K1 w - - 0 1', say: 'A pinned piece cannot run. So attack it again, with something cheap.', line: ['d6'], right: 'The pawn takes the knight next move. Pin first, then pile on.' },
    ], practice: { theme: 'pin', from: 620, count: 5 } },
    { id: 'skewer', name: 'The skewer', about: 'A pin turned around.', steps: [
      { fen: '8/8/8/3k3q/8/8/6P1/R5K1 w - - 0 1', say: 'The king and queen share a rank. Attack through one to reach the other.', line: ['Ra5+', 'Ke4', 'Rxh5'], right: 'The more valuable piece is in front and has to step aside. Look for kings and queens on the same line.' },
    ], practice: { theme: 'skewer', from: 580, count: 5 } },
    { id: 'discovered', name: 'The discovered attack', about: 'Move one piece, attack with two.', steps: [
      { fen: '4k3/3q4/8/8/4N3/8/5PPP/4R1K1 w - - 0 1', show: ['e1e8'], say: 'When your knight leaves the e-file, the rook gives check. The knight can go anywhere, so make it hurt.', line: ['Nf6+', 'Kd8', 'Nxd7'], right: 'Check from the rook, and the knight hits the queen. The piece that moves can do whatever it likes.' },
    ], practice: { theme: 'discoveredAttack', from: 600, count: 5 } },
    { id: 'guard', name: 'Remove the guard', about: 'Take the piece that holds it together.', steps: [
      { fen: '6k1/1p3ppp/2n5/1B6/3b4/8/5PPP/3R2K1 w - - 0 1', show: ['c6d4'], say: 'Your rook attacks the bishop on d4, but the knight guards it. What if there were no knight?', line: ['Bxc6', 'bxc6', 'Rxd4'], right: 'An even trade first, then a free bishop. Whenever something is guarded once, look at the guard.' },
    ], practice: { theme: 'capturingDefender', from: 660, count: 4 } },
  ] },
  { id: 'plans', name: 'Make a plan', about: 'What to do when there is no tactic.', lessons: [
    { id: 'ahead', name: 'Trade when you are ahead', about: 'Fewer pieces, bigger lead.', steps: [
      { fen: '3r2k1/5pp1/7p/8/8/5N2/3R1PPP/6K1 w - - 0 1', say: 'You have an extra knight. Offer trades, and it will weigh more each time.', line: ['Rxd8+'], right: 'Knight and pawns against pawns alone. Trade pieces when ahead, and pawns when behind.' },
    ] },
    { id: 'rooks', name: 'Give your rooks a road', about: 'Open files and the seventh rank.', steps: [
      { fen: 'r4rk1/pp3ppp/2p5/8/8/2P5/PP3PPP/R4RK1 w - - 0 1', say: 'Rooks do nothing behind pawns. Find a file with none on it and put a rook there.', line: ['Rfd1'], also: ['Rad1', 'Rfe1', 'Rae1'], right: 'Whoever takes an open file first can use it to break in.' },
      { fen: '6k1/pp3pp1/7p/8/8/8/PP3PPP/3R2K1 w - - 0 1', say: 'And the end of the road is usually the seventh rank, where the pawns still stand at home.', line: ['Rd7'], right: 'It attacks b7 from the side and keeps the king shut in. A rook here is often worth a pawn by itself.' },
    ] },
    { id: 'passed', name: 'Push the passed pawn', about: 'With a rook behind it.', steps: [
      { fen: '6k1/5ppp/8/3P4/8/8/5PPP/3R2K1 w - - 0 1', say: 'No black pawn can stop yours, and your rook pushes from behind. Go.', line: ['d6', 'Kf8', 'd7', 'Ke7', 'd8=Q+'], right: 'The king came a move too late. A rook behind its pawn gets stronger with every step the pawn takes.' },
    ], practice: { theme: 'advancedPawn', from: 520, count: 4 } },
  ] },
  { id: 'endings', name: 'Endings that come up', about: 'Few pieces, exact answers.', lessons: [
    { id: 'race', name: 'Can the king catch it?', about: 'Draw a square and you know.', steps: [
      { fen: '8/8/8/1P6/8/8/6k1/K7 w - - 0 1', show: ['b5', 'b8', 'e5', 'e8'], say: 'Picture a square from your pawn to the last rank: b5, b8, e8, e5. If the king cannot step inside it on its move, it is too late.' },
    ], drill: 'race' },
    { id: 'opposition', name: 'Kings face to face', about: 'Whoever has to move gives way.', steps: [
      { fen: '3k4/8/4K3/4P3/8/8/8/8 w - - 0 1', say: 'Black had to step aside. Go round the other side, and the pawn walks in.', line: ['Kf7', 'Kd7', 'e6+'], right: 'Your king guards every square the pawn still has to cross.' },
      { fen: '4k3/8/8/4P3/4K3/8/8/8 b - - 0 1', say: 'Now defend. As long as you can meet the white king face to face, with one square between, it cannot get past.', line: ['Ke7'], also: ['Kd7', 'Kf7', 'Kd8', 'Kf8'], right: 'Stay in front of the pawn, and step up when the king does. Now play it out.' },
    ], drill: 'oppose' },
    { id: 'bridge', name: 'Build a bridge', about: 'The most useful win in rook endings.', steps: [
      { fen: '1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1', show: ['c1d1', 'd1d4'], say: 'Your king is stuck in front of its pawn. Push the black king away with a check, then lift your rook to the fourth rank. It will block the checks when your king comes out.' },
    ], drill: 'lucena' },
    { id: 'hold', name: 'Hold a rook ending', about: 'One pawn down, and still a draw.', steps: [
      { fen: '4k3/7R/r7/3KP3/8/8/8/8 b - - 0 1', show: ['a6h6'], say: 'Your rook keeps the white king off the sixth rank. When the pawn steps there instead, its king has lost its shelter: drop your rook to the far end and check from behind.' },
    ], drill: 'philidor' },
  ] },
]

export const LESSONS = COURSES.flatMap((c) => c.lessons)
export const lessonById = (id: string) => LESSONS.find((l) => l.id === id)
/** The lesson to take next: the one that helps most right now, or the first not finished yet. */
export const nextLesson = (done: Set<string>, wanted?: string | null) =>
  LESSONS.find((l) => l.id === wanted && !done.has(l.id)) ?? LESSONS.find((l) => !done.has(l.id)) ?? null
