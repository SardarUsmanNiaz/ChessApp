/** Where you are in a set: one dot each, coloured once answered. */
export const Dots = ({ results, total }: { results: (boolean | null)[]; total: number }) => (
  <span className="dots" role="img" aria-label={`${results.length} of ${total} done`}>
    {Array.from({ length: total }, (_, i) => <i key={i} className={i < results.length ? { true: 'yes', false: 'no', null: 'seen' }[String(results[i])] : i === results.length ? 'now' : ''} />)}
  </span>
)
