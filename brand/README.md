# The Sessa Chess brand

![Sessa Chess. Every move adds up.](hero.jpg)

## The idea

In the legend, Sessa invented chess and could name any reward. The wish was one grain of wheat on the first square, two on the second, four on the third, and so on across the board. It sounded modest. All the wheat in the kingdom could not pay it.

Getting better at chess works the same way. One game understood, one mistake fixed, one line remembered: small things that double. That is the promise of the app, in four words:

**Every move adds up.**

## The name

**Sessa Chess**, always both words in running text, each with a capital. In the app, where there is no doubt, it hardly needs saying at all.

## The mark

A pawn, the smallest piece, made of the first three squares of the legend: **one** grain is its head, **two** halves are its body, **four** squares of a board are its foot.

| File | Use it |
|---|---|
| `icon.svg` | App icon from 40 pixels up. The tile is a board of 8 by 8, and the pawn stands on four of its squares |
| `icon-small.svg` | App icon up to 32 pixels. Every edge falls on a whole pixel at 16 |
| `mark-on-dark.svg`, `mark-on-light.svg` | The pawn alone |
| `mark-one-colour.svg`, `logo-one-colour.svg` | Print, engraving, or any place with a single colour. It takes the colour of the text around it |
| `logo-on-dark.svg`, `logo-on-light.svg` | The first choice wherever the name is needed |
| `stacked-on-dark.svg`, `stacked-on-light.svg` | Square or tall places. The letters both words share, *ess*, stand exactly above each other |
| `hero.jpg` | Website, store page, and the social picture of the repository |

Leave at least one foot square of room on every side. Do not go below 16 pixels for the icon or 90 pixels in width for the logo. Do not recolour, outline, tilt or squash the pawn, and do not set it on a busy picture.

## Colours

| Name | Value | For |
|---|---|---|
| Field | `#17362f` | The frame of the app, dark backgrounds, the name on light |
| Baize | `#1f4a40` | Cards that stand out, squares on Field |
| Grain | `#f3c363` | The one thing that matters now, and the pawn on dark |
| Harvest | `#dd9f36` | The gold of the pawn on light. Shapes only, never text |
| Ivory | `#f7f1e2` | Text on Field, light squares |
| Ink | `#10251f` | Text on light |
| Page | `#edf2ed` | Light backgrounds |

Contrast: Ivory on Field is 11.6 to 1, Grain on Field 8.0, Ink on Page 14.2. Text on Grain is `#241803`, at 10.6. Harvest on Page is only 2.0, which is why it never carries text.

Gold is scarce. If two things on a screen are gold, one of them should not be.

## Type

[Commissioner](https://github.com/kosbarts/Commissioner) (SIL Open Font License) for everything. The name and large headings use its flared cut (`FLAR` 100, `VOLM` 100), weight 680. Text uses the plain cut. Sentence case throughout.

## Grains

The pattern of the brand is a row of squares holding 1, 2, 4, 8 grains and onwards. The count is always right; someone will check. In the app a grain stands for a day of practice, and a square of the calendar holds one, two or four of them.

## Voice

Plain, warm, exact. We say what happened and what to do next. We praise only what was earned, and never call a good move bad.

| Say | Not |
|---|---|
| Nf3 loses the bishop. Qd2 keeps it. | Oops! That was a blunder! |
| Every day you practise lays a grain on the board. | Crush your streak! |
| Your games could not be brought over. The old ones are untouched. | Something went wrong. |

## Making the picture files

`node scripts/brand.mjs` draws the app icons and the installer pictures again from the SVG files in this folder. Run it after changing one of them.
