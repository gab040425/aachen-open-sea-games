// Keys match article mediaId values or the final match ID in champions.js.
// For asset paths, accessibility text and cropping, see docs/memories-media.md.
export const memoriesMedia = {
  hero: {
    mediaLayout: 'single',
    aspectRatio: '1553:605',
    items: [
      {
        type: 'image',
        src: '/memories/hero/group-photo.webp',
        placeholder: 'ACOP group photograph',
        alt: 'A large group poses in rows on the indoor court beneath the event banner.',
        caption: 'Aachen Hackenberg Open: SEA Games group photograph.',
      },
    ],
  },

  nord: {
    mediaLayout: 'carousel',
    aspectRatio: '5:4',
    items: [
      {
        type: 'image',
        src: '/memories/volleyball-nord/team-celebration.jpg',
        placeholder: 'Volleyball celebration',
        alt: 'Players in black and gold turn towards one another with raised hands.',
        caption: 'Nord players gather in celebration on the volleyball court.',
      },
      {
        type: 'image',
        src: '/memories/volleyball-nord/spike.jpg',
        objectPosition: 'center top',
        placeholder: 'Volleyball spike',
        alt: 'Seen from behind, a player draws back an arm beneath a yellow and blue ball.',
        caption: 'Cristo Devinco delivers a powerful spike.',
      },
      {
        type: 'image',
        src: '/memories/volleyball-nord/block-at-net.jpg',
        placeholder: 'Block at the net',
        alt: 'A player reaches both hands above the volleyball net as the ball passes close by.',
        caption: 'Ethan Leonardi Karli rises above the net to attempt a block.',
      },
      {
        type: 'image',
        src: '/memories/volleyball-nord/overhead-set.jpg',
        placeholder: 'Overhead set',
        alt: 'A player in white raises the ball above his head as a teammate steps towards the net.',
        caption: 'Hans Teddy jumps to set the ball as his teammate approaches the net for an attack.',
      },
      {
        type: 'image',
        src: '/memories/volleyball-nord/net-contest.jpg',
        placeholder: 'Contest above the net',
        alt: 'Two opponents reach for the same ball above the volleyball net.',
        caption: 'An aerial showdown between Nord and Team Expired.',
      },
      {
        type: 'image',
        src: '/memories/volleyball-nord/team-huddle.jpg',
        placeholder: 'Volleyball team huddle',
        alt: 'Players in black and gold stand shoulder to shoulder in a tight circle.',
        caption: 'Nord rallies together ahead of the next point.',
      },
    ],
  },

  jogetBonito: {
    mediaLayout: 'carousel',
    aspectRatio: '16:9',
    items: [
      {
        type: 'image',
        src: '/memories/futsal/duel.jpg',
        placeholder: 'Futsal duel',
        alt: 'Players in blue and black stretch towards the ball from opposite sides.',
        caption: 'Joget Bonito goes head-to-head with Indo Leipzig.',
      },
      {
        type: 'image',
        src: '/memories/futsal/attack.jpg',
        placeholder: 'Futsal attack',
        alt: 'A player in a black kit moves the ball across the court with a defender behind him.',
        caption: 'Joget Bonito pushes forward on the attack.',
      },
      {
        type: 'image',
        src: '/memories/futsal/pre-match-meeting.jpg',
        placeholder: 'Meeting with the official',
        alt: 'Two players face an official holding a blue and white ball.',
        caption: 'The coin toss between Joget Bonito and Hannobrookyln ahead of the final.',
      },
      {
        type: 'image',
        src: '/memories/futsal/defend.jpg',
        placeholder: 'Futsal defence',
        alt: 'Players in white spread out in front of two opponents near the goal.',
        caption: 'Joget Bonito holds its ground against Hannobrookyln.',
      },
      {
        type: 'image',
        src: '/memories/futsal/forward-run.jpg',
        placeholder: 'Forward run',
        alt: 'A player in black sprints after the ball with two players in white behind him.',
        caption: 'Abdurrahman drives the ball forward as Hannobrooklyn players give chase.',
      },
      {
        type: 'image',
        src: '/memories/futsal/goalmouth-challenge.jpg',
        placeholder: 'Goalmouth challenge',
        alt: 'Players converge around a goalkeeper on the floor in front of the net.',
        caption: 'Ameer and Siroj battle for possession in front of goal as the goalkeeper goes to ground.',
      },
      {
        type: 'video',
        src: '/memories/futsal/cheering.mp4',
        poster: '/memories/futsal/cheering-poster.webp',
        placeholder: 'Futsal teams cheering',
        alt: 'Players cheer from the stands before players in black and white kits embrace on the court.',
        caption: 'A display of sportsmanship as Joget Bonito cheers for Hannobrookyln.',
      },
    ],
  },

  mixedDoubles: {
    mediaLayout: 'carousel',
    aspectRatio: '3:2',
    items: [
      {
        type: 'image',
        src: '/memories/badminton/rally-from-sideline.jpg',
        placeholder: 'Mixed doubles rally',
        alt: 'A player in red stands near the baseline facing opponents across the net.',
        caption: 'The first encounter between Racket Scientists and Trio Kwek Kwek.',
      },
      {
        type: 'image',
        src: '/memories/badminton/receiving-pair.jpg',
        placeholder: 'Doubles pair ready to receive',
        alt: 'Two badminton players crouch side by side with their rackets ready.',
        caption: 'Trio Kwek Kwek stands ready to return the shuttlecock.',
      },
      {
        type: 'image',
        src: '/memories/badminton/serving-pair.jpg',
        placeholder: 'Preparing to serve',
        alt: 'A badminton player holds a shuttle out in front of her racket as her partner waits behind.',
        caption: 'Racket Scientists prepares to serve with focus and precision.',
      },
      {
        type: 'image',
        src: '/memories/badminton/court-wide-view.jpg',
        placeholder: 'Mixed doubles court',
        alt: 'Two pairs face one another across the net with spectators seated along the far wall.',
        caption: 'The final battle between Racket Scientists and Trio Kwek Kwek in the deciding set.',
      },
    ],
  },

  tehPoci: {
    mediaLayout: 'carousel',
    aspectRatio: '4:5',
    items: [
      {
        type: 'image',
        src: '/memories/chess/players-at-board.jpg',
        placeholder: 'Chess players at the board',
        alt: 'Players lean over a row of chessboards beside a table marker numbered three.',
        caption: 'A player from teh poci studies the chessboard while his opponent considers his next move.',
      },
      {
        type: 'image',
        src: '/memories/chess/player-at-board.jpg',
        placeholder: 'Chess player concentrating',
        alt: 'A player wearing glasses looks down at the pieces in front of him.',
        caption: 'Michael Xhristiano Espranata studies the board with quiet concentration.',
      },
      {
        type: 'image',
        src: '/memories/chess/players-smiling.jpg',
        placeholder: 'Chess players across the board',
        alt: 'A smiling player rests his head on his hand across from another player.',
        caption: 'Jason Louis Laksono shares a light-hearted moment despite the intensity of competition.',
      },
    ],
  },

  heartbreak: {
    mediaLayout: 'carousel',
    aspectRatio: '16:9',
    items: [
      {
        type: 'image',
        src: '/memories/basketball/shot-at-rim.jpg',
        placeholder: 'Basketball shot',
        alt: 'Players under the basket watch the ball approach the hoop from the right.',
        caption: 'Indo AIX against Harimau Malaya.',
      },
      {
        type: 'image',
        src: '/memories/basketball/ball-above-rim.jpg',
        placeholder: 'Basketball above the rim',
        alt: 'The ball hangs just above the hoop as the players below look up.',
        caption: 'A moment of suspense as the ball hangs above the rim.',
      },
      {
        type: 'image',
        src: '/memories/basketball/possession-contest.jpg',
        placeholder: 'Contest for possession',
        alt: 'Two basketball players bend low over the ball while others close in.',
        caption: 'Pascal Szczygiel fights for possession and secures the rebound.',
      },
      {
        type: 'image',
        src: '/memories/basketball/contested-shot.jpg',
        placeholder: 'Contested shot',
        alt: 'A player raises the ball towards the basket as a defender reaches up to challenge.',
        caption: 'Karim Mohamed Saleh contests Jethro Noah Wanggae\'s shot beneath the basket.',
      },
    ],
  },

  fightback: {
    mediaLayout: 'carousel',
    aspectRatio: '16:9',
    items: [
      {
        type: 'image',
        src: '/memories/volleyball-fightback/attack-against-block.jpg',
        placeholder: 'Attack against two blockers',
        alt: 'Two volleyball players jump with their arms raised opposite an attacker at the net.',
        caption: 'Oyen Belang breaks through ISAR München\'s two mans block.',
      },
      {
        type: 'image',
        src: '/memories/volleyball-fightback/block-at-net.jpg',
        placeholder: 'Block at the net',
        alt: 'An attacker reaches towards the ball above the net as two opponents jump to block.',
        caption: 'Pieter Chehan Setiawan reads Teh Hui Ying\'s setter dump and shuts it down at the net.',
      },
      {
        type: 'image',
        src: '/memories/volleyball-fightback/team-huddle.jpg',
        placeholder: 'Volleyball huddle',
        alt: 'Players in dark jerseys with patterned white panels put their arms around one another.',
        caption: 'ISAR München comes together to celebrate a hard-fought comeback.',
      },
    ],
  },

  preparation: {
    mediaLayout: 'collage',
    aspectRatio: '4:3',
    items: [
      {
        type: 'image',
        src: '/memories/preparation/committee-bonding.jpg',
        placeholder: 'Committee group photo',
        alt: 'A group poses in several rows in front of a projection screen.',
        caption: 'Committee members gather for a group photo during the October bonding session.',
      },
      {
        type: 'image',
        src: '/memories/preparation/banner-setup.jpg',
        placeholder: 'Hanging the event banner',
        alt: 'Several people hold a large printed banner against the wooden wall of the hall.',
        caption: 'Crew members put up the official event banner during venue preparations.',
      },
      {
        type: 'image',
        src: '/memories/preparation/net-setup.jpg',
        placeholder: 'Setting up the net',
        alt: 'Two people reach up to adjust a volleyball net at the post.',
        caption: 'Committee members work together to set up the volleyball net.',
      },
      {
        type: 'image',
        src: '/memories/preparation/committee-gathering.jpg',
        placeholder: 'Committee gathering',
        alt: 'A large group sits together in rows facing the camera.',
        caption: 'Committee members gather for a coordination meeting ahead of the Games.',
      },
      {
        type: 'image',
        src: '/memories/preparation/crew-portrait.jpg',
        placeholder: 'Crew portrait',
        alt: 'Four people wearing lanyards pose together beside the court.',
        caption: 'Crew members take a moment to pose for the camera between their duties.',
      },
    ],
  },

  spectators: {
    mediaLayout: 'collage',
    items: [
      {
        type: 'video',
        src: '/memories/spectators/crowd-cheering.mp4',
        poster: '/memories/spectators/crowd-cheering-poster.webp',
        aspectRatio: '1:1',
        placeholder: 'Crowd cheering',
        alt: 'Seated spectators watch the court, then stand, clap and throw their arms in the air.',
        caption: 'The crowd watches intently before erupting into cheers and applause.',
      },
      {
        type: 'image',
        src: '/memories/spectators/supporters-applauding.jpg',
        aspectRatio: '4:3',
        placeholder: 'Supporters applauding',
        alt: 'People in the stands raise their hands and applaud behind a railing.',
        caption: 'Players and spectators rise from their seats, applauding and cheering from the sidelines.',
      },
      {
        type: 'image',
        src: '/memories/spectators/malaysian-flag.jpg',
        aspectRatio: '4:3',
        placeholder: 'Malaysian flag in the stands',
        alt: 'A group poses on the bleachers behind a Malaysian flag draped over the rail.',
        caption: 'Malaysian players and supporters gather in the stands for a group photograph with the Jalur Gemilang.',
      },
      {
        type: 'image',
        src: '/memories/spectators/courtside-reactions.jpg',
        aspectRatio: '1:1',
        placeholder: 'Courtside reactions',
        alt: 'People beside a tabletop scoreboard look towards the court with arms raised.',
        caption: 'Organisers and spectators react to the action unfolding on the court.',
      },
      {
        type: 'video',
        src: '/memories/spectators/rowing-cheer.mp4',
        poster: '/memories/spectators/rowing-cheer-poster.webp',
        aspectRatio: '1:1',
        placeholder: 'Rowing cheer',
        alt: 'Spectators seated one behind another lean back together, then turn and laugh.',
        caption: 'Spectators attempt a Harlem rowing cheer, bringing laughter and excitement to the stands.',
      },
    ],
  },

  food: {
    mediaLayout: 'collage',
    aspectRatio: '4:3',
    items: [
      {
        type: 'image',
        src: '/memories/vendors/group-dining.jpg',
        placeholder: 'Friends eating together',
        alt: 'A group shares food and drinks at a table beside an open doorway.',
        caption: 'Friends gather over food and drinks, taking a break from the action on the courts.',
      },
      {
        type: 'image',
        src: '/memories/vendors/geprek-semarangan.jpg',
        placeholder: 'Food stall team',
        alt: 'Two people in red shirts and branded aprons pose behind a table of dishes and drinks.',
        caption: 'The team behind Geprek Semarangan Aachen at their food stall, showcasing their Indonesian chicken and rice dishes.',
      },
      {
        type: 'image',
        src: '/memories/vendors/noodle-bowls.jpg',
        placeholder: 'Bowls of noodles',
        alt: 'An overhead view of bowls of noodles with greens, condiments and drinks.',
        caption: 'Bowls of noodles, fresh vegetables and familiar Southeast Asian flavours bring a taste of home to Aachen.',
      },
    ],
  },

  V13: {
    mediaLayout: 'single',
    items: [
      {
        type: 'image',
        src: '/memories/winners/nord.jpg',
        placeholder: 'Volleyball team portrait',
        alt: 'Players in black and gold pose in two rows with a volleyball on the floor in front.',
        caption: 'Nord receiving the volleyball title.',
      },
    ],
  },

  B09: {
    mediaLayout: 'single',
    items: [
      {
        type: 'image',
        src: '/memories/winners/koln-ambyar.jpg',
        placeholder: 'Basketball team portrait',
        alt: 'A group in dark basketball jerseys poses with medals on the court.',
        caption: 'Köln Ambyar receiving the basketball title.',
      },
    ],
  },

  F19: {
    mediaLayout: 'single',
    items: [
      {
        type: 'image',
        src: '/memories/winners/joget-bonito.jpg',
        placeholder: 'Futsal team portrait',
        alt: 'Players in black and gold pose with medals and a Malaysian flag.',
        caption: 'Joget Bonito receiving the futsal title.',
      },
    ],
  },

  MD19: {
    mediaLayout: 'single',
    items: [
      {
        type: 'image',
        src: '/memories/winners/bkt.jpg',
        placeholder: 'Men’s doubles awards',
        alt: 'Two medal recipients pose side by side holding matching patterned gift bags.',
        caption: 'BKT receiving the men’s doubles title.',
      },
    ],
  },

  XD13: {
    mediaLayout: 'single',
    items: [
      {
        type: 'image',
        src: '/memories/winners/trio-kwek-kwek.jpg',
        placeholder: 'Mixed doubles awards',
        alt: 'Two medal recipients stand in front of the bleachers holding envelopes and gifts.',
        caption: 'Trio Kwek Kwek receiving the mixed doubles title.',
      },
    ],
  },

  C01: {
    mediaLayout: 'single',
    items: [
      {
        type: 'image',
        src: '/memories/winners/asv.jpg',
        placeholder: 'Chess awards',
        alt: 'Five people pose together with medals, envelopes and patterned gift bags.',
        caption: 'ASV (cưng oiii) receiving the Chess title.',
      },
    ],
  },
};
