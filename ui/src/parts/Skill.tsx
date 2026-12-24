import examples from '../lib/examples.json'
import type { Skill } from '../lib/themes'
import { Diagram } from './Diagram'

const EXAMPLES = examples as Record<string, { fen: string; from: string; to: string }>
export const exampleOf = (theme: string) => EXAMPLES[theme]

/** A theme as a picture of itself, with how the player is doing at it. */
export function SkillTile({ skill, solved = 0, all = 0, onPick }: { skill: Skill; solved?: number; all?: number; onPick: () => void }) {
  const example = exampleOf(skill.id)
  return (
    <button className="tile" title={skill.about} onClick={onPick}>
      {example && <Diagram fen={example.fen} arrow={example} />}
      <strong>{skill.name}</strong>
      {all ? <span className="gauge" title={`${solved} of ${all} solved`}><i style={{ width: `${(solved / all) * 100}%` }} /></span> : null}
      <small>{all ? `${solved} of ${all} solved` : 'Not tried yet'}</small>
    </button>
  )
}
