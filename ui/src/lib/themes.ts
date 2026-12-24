export interface Skill { id: string; name: string; about: string }

/** What each puzzle theme teaches, in the order worth learning them. */
export const SKILL_GROUPS: { name: string; skills: Skill[] }[] = [
  { name: 'Win material', skills: [
    { id: 'hangingPiece', name: 'Loose pieces', about: 'Before anything clever, look for what is simply undefended.' },
    { id: 'fork', name: 'Forks', about: 'One piece attacks two at once. Knights are the masters of it.' },
    { id: 'pin', name: 'Pins', about: 'A piece that cannot move without exposing something better behind it.' },
    { id: 'skewer', name: 'Skewers', about: 'The valuable piece stands in front, moves away, and leaves the other behind.' },
    { id: 'discoveredAttack', name: 'Discovered attacks', about: 'Move one piece and another speaks. The mover can do damage for free.' },
    { id: 'trappedPiece', name: 'Trapped pieces', about: 'Some pieces have nowhere left to go. Attack those.' },
    { id: 'capturingDefender', name: 'Remove the defender', about: 'If one piece holds everything together, take it.' },
    { id: 'deflection', name: 'Deflection', about: 'Force a defender away from its job.' },
    { id: 'attraction', name: 'Attraction', about: 'Lure a piece, often the king, to a worse square.' },
    { id: 'intermezzo', name: 'In-between moves', about: 'The recapture can wait if there is something stronger first.' },
    { id: 'xRayAttack', name: 'X-rays', about: 'Power that works straight through another piece.' },
    { id: 'interference', name: 'Interference', about: 'Put something in the way of two pieces that rely on each other.' },
    { id: 'clearance', name: 'Clearance', about: 'Your own piece is in the way. Move it with tempo.' },
  ] },
  { name: 'Attack the king', skills: [
    { id: 'mateIn1', name: 'Mate in one', about: 'Train your eye until these take a second.' },
    { id: 'mateIn2', name: 'Mate in two', about: 'Start with forcing moves: every check, then every capture.' },
    { id: 'mateIn3', name: 'Mate in three', about: 'Same method, one step deeper.' },
    { id: 'doubleCheck', name: 'Double checks', about: 'Two checks at once. The king has to move.' },
    { id: 'exposedKing', name: 'Exposed kings', about: 'When the cover is gone, look for checks before anything else.' },
    { id: 'attackingF2F7', name: 'The f7 weakness', about: 'Only the king guards it at the start of the game.' },
    { id: 'kingsideAttack', name: 'Kingside attacks', about: 'Bring enough pieces, then open a line.' },
    { id: 'sacrifice', name: 'Sacrifices', about: 'Give something now for something bigger a move or two later.' },
  ] },
  { name: 'Think deeper', skills: [
    { id: 'defensiveMove', name: 'Defence', about: 'Find the one move that holds everything.' },
    { id: 'quietMove', name: 'Quiet moves', about: 'No check, no capture, and still nothing stops it.' },
    { id: 'zugzwang', name: 'Zugzwang', about: 'Every move makes things worse, and somebody has to move.' },
    { id: 'advancedPawn', name: 'Advanced pawns', about: 'A pawn near the end is worth far more than one.' },
    { id: 'promotion', name: 'Promotion', about: 'Clear the last few squares, whatever it costs.' },
    { id: 'underPromotion', name: 'Underpromotion', about: 'Now and then a queen is the wrong choice.' },
  ] },
  { name: 'Endgames', skills: [
    { id: 'pawnEndgame', name: 'Pawn endgames', about: 'Every tempo counts. Calculate to the end.' },
    { id: 'rookEndgame', name: 'Rook endgames', about: 'The most common ending. Keep the rook active.' },
    { id: 'bishopEndgame', name: 'Bishop endgames', about: 'Fix their pawns on your bishop’s colour.' },
    { id: 'knightEndgame', name: 'Knight endgames', about: 'Slow pieces and far-off pawns.' },
    { id: 'queenEndgame', name: 'Queen endgames', about: 'Checks matter more than pawns.' },
  ] },
]

/** Checkmates worth knowing by sight. The names are the ones players use. */
export const MATES: Skill[] = [
  { id: 'backRankMate', name: 'Back-rank mates', about: 'A king shut in by its own pawns.' },
  { id: 'smotheredMate', name: 'Smothered mate', about: 'A knight gives mate while the king is boxed in by its own pieces.' },
  { id: 'operaMate', name: 'Opera mate', about: 'A rook lands on the back rank, guarded by a bishop. Morphy played it at the opera.' },
  { id: 'pillsburysMate', name: 'Pillsbury’s mate', about: 'The rook checks along the g-file while a bishop covers the corner.' },
  { id: 'anastasiaMate', name: 'Anastasia’s mate', about: 'A knight and a rook trap the king against the side of the board.' },
  { id: 'arabianMate', name: 'Arabian mate', about: 'Rook next to the king, knight guarding the rook.' },
  { id: 'bodenMate', name: 'Boden’s mate', about: 'Two bishops cross their diagonals on a castled king.' },
  { id: 'doubleBishopMate', name: 'Two bishops', about: 'Side by side, they cover every way out.' },
  { id: 'morphysMate', name: 'Morphy’s mate', about: 'A bishop gives check and a rook closes the next file.' },
  { id: 'epauletteMate', name: 'Epaulette mate', about: 'The king’s own pieces stand on both shoulders and block it.' },
  { id: 'swallowstailMate', name: 'Swallow’s tail', about: 'The queen is face to face with the king, and its own pieces block the corners.' },
  { id: 'dovetailMate', name: 'Dovetail mate', about: 'The queen checks from a corner of the king; the two free squares are blocked.' },
  { id: 'cornerMate', name: 'Corner mate', about: 'A rook and a knight finish a king in the corner.' },
  { id: 'hookMate', name: 'Hook mate', about: 'Pawn guards knight, knight guards rook, rook gives mate.' },
  { id: 'killBoxMate', name: 'Box mate', about: 'Queen and rook close a box of three by three squares around the king.' },
  { id: 'triangleMate', name: 'Triangle mate', about: 'Queen, rook and king stand in a triangle, and there is no way out of it.' },
  { id: 'vukovicMate', name: 'Vuković’s mate', about: 'Rook and knight work together, with a third piece guarding the rook.' },
  { id: 'blindSwineMate', name: 'Two rooks on the seventh', about: 'The rooks eat everything in front of the king, then the king.' },
  { id: 'balestraMate', name: 'Balestra’s mate', about: 'A bishop gives check while the queen covers the way out.' },
]
export const ALL_SKILLS = [...SKILL_GROUPS.flatMap((g) => g.skills), ...MATES]
const NAMES = new Map(ALL_SKILLS.map((s) => [s.id, s]))
export const skill = (id: string) => NAMES.get(id)
