import { Fragment } from 'react';
import { MatchCard, MatchesState } from './MatchComponents';

const rounds = [
  ['QUARTERFINAL', 'Quarterfinals'],
  ['SEMIFINAL', 'Semifinals'],
  ['THIRD_PLACE', 'Third Place'],
  ['FINAL', 'Grand Final'],
];

export default function Knockouts({ matches, competition, sport }) {
  const stages = new Map();
  for (const match of matches) {
    const stage = match.scoring?.stageKey;
    if (!stages.has(stage)) stages.set(stage, []);
    stages.get(stage).push(match);
  }
  const divisions = (sport === 'chess'
    ? [['', ''], ['C1_', 'C1 Championship'], ['C2_', 'C2 Community']]
    : [['', '']])
    .map(([prefix, name]) => ({
      prefix,
      name,
      rounds: rounds.map(([stage, label]) => ({ stage, label, cards: stages.get(prefix + stage) }))
        .filter(({ cards }) => cards?.length),
    }))
    .filter(division => division.rounds.length);

  if (!divisions.length) {
    return <MatchesState title="No knockout fixtures yet"><p>Knockout fixtures will appear here once they are published for this competition.</p></MatchesState>;
  }

  return (
    <div className="matches-knockouts">
      {divisions.map(({ prefix, name, rounds: divisionRounds }) => (
        <section key={prefix} className="matches-knockouts__division" aria-label={name || 'Knockout rounds'}>
          {name && <h3>{name}</h3>}
          {divisionRounds.map(({ stage, label, cards }, index) => (
            <Fragment key={stage}>
              {index > 0 && <div className="matches-knockouts__progression" aria-hidden="true">↓</div>}
              <div className="matches-knockouts__round">
                {name ? <h4>{label}</h4> : <h3>{label}</h3>}
                <ol className="matches-list matches-knockouts__cards">
                  {cards.map(match => (
                    <MatchCard key={match.matchId} match={match} knockout featured={stage === 'FINAL'}
                      selection={{ competition, day: match.day, view: 'knockouts' }} />
                  ))}
                </ol>
              </div>
            </Fragment>
          ))}
        </section>
      ))}
    </div>
  );
}
