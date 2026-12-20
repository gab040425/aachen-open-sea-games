export const sport = [
  {
    number: '01', category: 'Volleyball', layout: 'media-left',
    title: "Nobody Could Stop Nord.",
    paragraphs: [
      "Six matches. Six victories. From the opening group-stage match to the championship final, Team Nord remained undefeated. Their final encounter with ISAR München proved to be a closely contested battle, with neither side willing to give in. Team Nord held their ground and ultimately secured the championship, bringing an exceptional campaign to a fitting conclusion.",
    ],
    mediaId: 'nord',
    stats: [['6', 'Matches'], ['6', 'Victories'], ['0', 'Defeats']],
    results: [['Final · Sets won', '2–1', 'V13']],
    note: 'Nord vs ISAR München · Fourth set tied 20–20.',
    links: [['Semifinal', 'V11']],
  },
  {
    number: '02', category: 'Futsal', layout: 'media-right',
    title: "Five Games. Seventeen Goals. One Champion.",
    paragraphs: [
      "Joget Bonito left little room for doubt. With five consecutive victories, seventeen goals scored and only two conceded, they completed an undefeated campaign, defeating Hannobrookyln 3–1 in the final.",
    ],
    mediaId: 'jogetBonito',
    stats: [['5', 'Victories'], ['17', 'Goals scored'], ['2', 'Goals conceded']],
    results: [
      ['Group stage', '2–0', 'F03'], ['Group stage', '6–0', 'F11'],
      ['Quarterfinal', '3–1', 'F15'], ['Semifinal', '3–0', 'F17'], ['Final', '3–1', 'F19'],
    ],
  },
  {
    number: '03', category: 'Badminton Mixed Doubles', layout: 'feature',
    title: "The Tables Turned.",
    paragraphs: [
      "Racket Scientists entered the final having won every match, including a closely contested 30–28 group-stage victory over Trio Kwek Kwek. With an unbeaten record and a previous victory over their opponents, they were just one match away from completing a perfect campaign.",
      "When Racket Scientists claimed the opening set 21–16, everything seemed to be going according to plan. But Trio Kwek Kwek had other plans. They fought back to take the second set 21–15, forcing the championship into a decisive third set.",
      "With everything still to play for, Trio Kwek Kwek held their nerve and secured a narrow 21–19 victory. They had turned their earlier defeat into the sweetest possible revenge, ending Racket Scientists' unbeaten run when it mattered most.",
    ],
    mediaId: 'mixedDoubles',
    teams: 'Racket Scientists vs Trio Kwek Kwek',
    results: [['Group stage', '30–28', 'XD04'], ['Final', '1–2', 'XD13']],
    sets: ['21–16', '15–21', '19–21'],
  },
  {
    number: '04', category: 'Chess Category 2', layout: 'media-left',
    title: "A Tale of Two Halves.",
    paragraphs: [
      "Five matches. Five defeats. Not a single team-match victory in the group stage. For teh poci, it was a difficult start to the tournament.",
      "But the tournament wasn't over for teh poci. They returned for the Category 2 knockouts, defeated DASH 4–0 in the semifinal and repeated the same result against The ACP in the final.",
      "The team that couldn't win a match in the group stage didn't drop a single point in the knockouts.",
      "It wasn't the perfect beginning, but it was certainly the perfect ending.",
    ],
    mediaId: 'tehPoci',
    journey: [['Group stage', 'LLLLL'], ['Knockouts', 'WW']],
    stats: [['0', 'Group-stage victories'], ['2', 'Knockout victories'], ['8–0', 'Knockout boards']],
    links: [['Semifinal', 'C37'], ['Final', 'C40']],
  },
  { group: 'Semifinals', articles: [
      {
        number: '05', category: 'Basketball', layout: 'compact',
        title: "One Point from Heartbreak.",
        paragraphs: [
          "A place in the final separated Indo AIX and Harimau Malaya. By the end of their semifinal, just one point separated them on the scoreboard. Indo AIX secured a 33–32 victory in the closest basketball match of the tournament.",
        ],
        mediaId: 'heartbreak',
        teams: 'Indo AIX vs Harimau Malaya',
        results: [['Semifinal', '33 — 32', 'B07']],
      },
      {
        number: '06', category: 'Volleyball', layout: 'compact',
        title: "The Fightback.",
        paragraphs: [
          "After losing the opening set 22–25 against Oyen Belang, ISAR München responded with a commanding 25–9 second set. They carried that momentum into the deciding set, winning 15–8 and securing their place in the final.",
        ],
        mediaId: 'fightback',
        teams: 'ISAR München vs Oyen Belang',
        results: [['Semifinal', '2 — 1', 'V12']],
        sets: ['22–25', '25–9', '15–8'],
      },
  ] },
];

export const community = [
  {
    number: '07', category: 'Preparation', layout: 'collage',
    title: "Before the First Whistle.",
    paragraphs: [
      "Long before the first whistle, there were meetings, preparations and countless small decisions. From the October bonding session to setting up the venue, Aachen Hackenberg Open: SEA Games was built by people who gave their time to create something for the community.",
    ],
    mediaId: 'preparation',
  },
  {
    number: '08', category: 'THE SPECTATORS', layout: 'spectator-collage',
    title: "More Than a Crowd.",
    paragraphs: [
      "Not everyone came to compete. Some came to cheer for their friends, others to support their favourite teams or simply enjoy the weekend. From the cheers in the stands to the conversations between matches, the spectators were just as much a part of the games as the players themselves.",
    ],
    mediaId: 'spectators',
  },
  {
    number: '09', category: 'Food & Beverages', layout: 'collage',
    title: "A Taste of Home.",
    paragraphs: [
      "Thousands of kilometres away from Southeast Asia, familiar flavours brought a little piece of home to Aachen. Between matches, the food stalls became another gathering place for participants and friends.",
    ],
    mediaId: 'food',
    tone: 'warm',
  },
];
