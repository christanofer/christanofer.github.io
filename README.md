# Christan Christofer Asaithambi: portfolio

One scroll, five sets: my name with the sun rising behind it and a figure working on top of it, a
restaurant kitchen, a cinema, a globe that works as a clock, and Singapore at dawn.

## Run it
The page needs a small web server (double-clicking index.html will not load the 3D scenes):

    python -m http.server 8000

then open http://localhost:8000. To put it online, upload this whole folder to GitHub Pages
or Netlify. There is nothing to build.

## Change things
| What | Where |
| --- | --- |
| Any wording, job details, case studies | `index.html` |
| Journey stops (place, coordinates, year on the dial) | the `<article>` tags in `index.html` |
| The Work Holiday Pass panel | `class="right"` in `index.html` |
| Tool tickets in the kitchen | `js/tools.js` |
| List of videos and posters | `js/work.js` |
| Colours, fonts, spacing | `css/site.css` |
| Scenes | `js/hero.js`, `cinema.js`, `pass.js`, `globe.js`, `skyline.js` |
| Light, colour grade, grain | `js/post.js` |

"Available from January 2027" changes to "Available immediately" by itself on 1 January 2027,
Singapore time (`data-avail` in `index.html`, date in `js/ui.js`).

Full videos are in `assets/video`. The cinema opens on `assets/gl/showreel.mp4`, a 12-second
cut of the ENS work. The cinema wall plays `assets/gl/wall.mp4`. If you replace a video, remake both.

## Link preview
LinkedIn and WhatsApp show `assets/img/preview.jpg` when the link is shared.

## The previous website
The site that was here before is kept complete in the branch `backup-old-site-2026-12-24`.

## Credits
Scenes and code were written for this site. The five-scene cinematic format was inspired by
Gireesh Kumar Reddy's portfolio; none of his code, footage or images are used here.
The seated figure was posed and rendered from the MakeHuman base body (public domain, CC0).
three.js (MIT). Big Shoulders and Hanken Grotesk fonts (SIL Open Font License).
