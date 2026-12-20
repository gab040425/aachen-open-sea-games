# Memories media

## Add a photograph or clip

1. Place the original under `public/memories/`. Use lowercase kebab-case and lowercase extensions. Rename JPEGs to `.jpg` without re-encoding. Check for collisions before renaming.
2. Use `hero/` for the cover, `volleyball-nord/` for Nord and `volleyball-fightback/` for the ISAR comeback. Other sports use `futsal/`, `basketball/`, `badminton/` and `chess/`. Community stories use `preparation/`, `spectators/` and `vendors/`. Awards go in `winners/`, interviews in `pics/` and paper SVGs in `textures/`.
3. Edit the appropriate `items` array in `src/data/memories/media.js`. Match the key to the article's `mediaId` in `articles.js` or the final match ID in `champions.js`. Array order controls slide and collage order.

```js
{
  type: 'image',
  src: '/memories/basketball/ball-above-rim.jpg',
  placeholder: 'Ball above the rim',
  alt: 'Players look up at a basketball above the rim.',
  caption: 'A moment of suspense as the ball hangs above the rim.',
  objectPosition: '50% 40%',
}
```

Use the case-sensitive public URL without the `public` prefix. A missing source (`src: null`) or load error shows the short placeholder. A caption supplies editorial context beneath the frame. An optional `credit` follows it. Describe visible action in `alt` without inferring names or outcomes.

For video, use `type: 'video'`, the MP4 URL and a `poster` URL pointing to a frame saved beside the clip as `<video-name>-poster.webp`. The player uses `alt` as its accessible label, native controls and `preload="none"`. Check playback and the poster before publishing.

## Framing and portraits

- Set `mediaLayout` to `single`, `carousel` or `collage`. Use ratios such as `3:2`. Multi-slide carousels share the section ratio, falling back to the first slide. Otherwise the item ratio takes precedence over the section. The final fallback is `4:3`.
- The default `objectFit: 'cover'` crops around the centre. Adjust `objectPosition` to move the focal point or use `contain` to show the entire image with possible empty space. Check narrow screens too. The five-item spectator layout uses CSS to equalise row heights.
- Update `portrait`, `portraitAlt` and optional `objectPosition` in `src/data/memories/picInterviews.js`. Check the name, club and role against the organiser's list. Portraits use a 3:4 frame and load directly from the configured URL. Missing images show a placeholder.

## Caption and identity checks

These details require organiser or photographer confirmation. Existing editorial wording is preserved.

| File under `public/memories/` | Check |
| --- | --- |
| `volleyball-nord/spike.jpg` | Player preparing to strike. Confirm attribution. |
| `volleyball-nord/block-at-net.jpg` | Block attempt visible. Confirm player and opponent. |
| `volleyball-nord/overhead-set.jpg` | Player in white sets at the net. Check setter and team attribution. |
| `volleyball-nord/net-contest.jpg` | Two players contest the ball. Confirm opponent. |
| `futsal/duel.jpg` | Players contest the ball. Confirm opponent. |
| `futsal/pre-match-meeting.jpg` | Players meet the official. Toss and round require context. |
| `futsal/cheering.mp4` | Clip moves from stands to players embracing. Confirm cheering direction and team spelling. |
| `badminton/receiving-pair.jpg` | Pair ready to receive. Confirm stage and team. |
| `badminton/court-wide-view.jpg` | Doubles action. Confirm deciding set. |
| `chess/players-smiling.jpg` | Smiling player. Confirm identity and whether this was the final. |
| `basketball/shot-at-rim.jpg` | Ball near the rim. Confirm teams. |
| `basketball/contested-shot.jpg` | Contested shot. Confirm names and round. |
| `volleyball-fightback/block-at-net.jpg` | Net play. Confirm players and setter dump. |
| `preparation/committee-bonding.jpg` | Group photo. Confirm October date. |
| `preparation/committee-gathering.jpg` | Posed group in seating. Confirm meeting context before describing as coordination meeting. |
| `winners/nord.jpg` | Posed group with medals. Caption suggests presentation. Confirm team. |
| `winners/koln-ambyar.jpg` | Posed group with medals. Confirm team and presentation wording. |
| `winners/joget-bonito.jpg` | Team posing with flag and medals. Confirm attribution. |
| `winners/bkt.jpg` | Pair posing with medals and prizes. Confirm attribution. |
| `winners/trio-kwek-kwek.jpg` | Pair posing with prizes. Confirm attribution. |
| `winners/asv.jpg` | Group with medals and prizes. Check category specificity. |
| `pics/chew-zi-jie.jpg` | Portrait present. Confirm identity with organiser. |
| `pics/riovalen-wijaya.jpg` | Portrait present. Confirm identity with organiser. |
| `pics/khoa-minh.jpg` | Portrait present. Confirm identity with organiser. |
