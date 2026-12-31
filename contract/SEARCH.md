# How search works

Rules and a word list, no model and no floating point. `services/search` (Java) and any copy in TypeScript must give the same answer, byte for byte, for every case in `search-cases.json`. All word data is in `lexicon.json`; this file has the steps. Strings compare by code units. Division drops the remainder.

## 1. Words
Cut the text to 200 code units, never through a surrogate pair. Replace, one for one: `‘ ’ ʼ ′` with `'`, `“ ” ″` with `"`, `‐ ‑ ‒ – — −` with `-`, `×` with `x`, no-break space, tab and return with a space. Then find tokens, leftmost first, with this expression (`u` flag in JavaScript):

    [0-9]{1,3}(?:,[0-9]{3}){1,3}(?![0-9])(?:\.[0-9]{1,9})?|[0-9]+(?:\.[0-9]{1,9}|½)?|[\p{L}\p{M}]+(?:'[\p{L}\p{M}]+){0,3}|[$€£&+"'~-]|[,.;:!?()\n]

`&` is the word "and", `~` the word "around". `. ; : ! ? ( )` and a new line are stops; `,` is a comma. Keep `-` only when a number or money sign comes next, and `" ' +` only when they touch the number before them (and `'` not when a word touches it).
**Fold**: plain marks as above, NFD, drop `\p{M}`, lower case, drop a final `'s`, drop other `'`.
**Stem**: `ies` to `y` (over 4 letters); drop `es` after `ss sh ch x z` (over 4); else drop `s` unless the word ends in `ss us is` (over 3).

**Phrases** are looked up longest first over touching word tokens; at each length the exact folded phrase, then all words stemmed. When two entries share a stem, the first in this order stays: feelings, colors, kinds, techniques, sizes, shapes, places, subjects, wider, cheap, negations, hedges, fillers, then the words of compare, trailing, units, axes, money and times as fillers. A single word listed in `realWords` matches only exactly.

## 2. What the shop knows
For each work, **keys** come from its subjects, title and medium: a subject or technique phrase gives its lexicon key, a word with no meaning gives its stem, anything else gives nothing. A subject key remembers the first subject text that gave it. The artist's words are read with the **prose** list: each feeling's `prose` words, then subjects, techniques and colors. Single words in `notInProse` never count there. A word with no meaning at all gives its stem. A key is skipped when one of the 3 tokens before it, in the same sentence, is in `proseNegations`. Feelings are stored as `feeling:calm`. The first place wins.

## 3. Slips of the keys
A typed word of 4 to 24 letters is corrected when neither the lexicon (any word of any phrase, `realWords` and stems too) nor the shop (names, titles, subjects, mediums, any key) has it. Candidates have 4 letters or more: words of all lexicon phrases, and unknown words of shop names, titles, subjects and mediums. The first letter must be the same, or the first two swapped. Allowed: 1 slip (letter added, missing, changed, or two neighbors swapped), or 2 from 8 letters on. Between two four-letter words, one changed letter is not a slip. Best is: fewest slips; keeps every typed letter; use 0 before 1 before 2 (0 lexicon words with a meaning, 1 shop words and number words, 2 fillers); code units.

## 4. Reading, left to right
First mark titles: a full title counts when it is the whole text, or has two words or more and one that isn't a filler. Commas between its words are passed over; the longest wins. It is a soft part worth 100. Words inside a title can add soft parts but never limits, places or negations, and are never left out.

At each token, the first that applies:
1. Comma or stop: ends a waiting "no".
2. Artist: a full name; or one name word (then further ones of the same artist) if the word means nothing else or follows a `nameCues` word.
3. Amount (section 5).
4. Bare number: left out, or dropped when a `counted` word follows.
5. `roomMoods` word right before a `rooms` word or a place: dropped ("a gloomy hallway").
6. A hedge right before a feeling or color: dropped.
7. `shades` right before a color belong to the color ("dark blue" is blue).
8. Feeling, color, subject, kind, size, shape, technique, or a word that is a key in this shop. A technique some work uses is a soft subject; otherwise it means its kind.
9. Negation: waits for what it is about. It ends at a stop, a comma, a `negationEnds` word, or the fifth filler.
10. Place: noted. Cheap: noted. Filler: skipped. One letter: skipped. Anything else: `ignored`.

A waiting "no" turns the next part into a `not`. "Or" carries it on to the next part of the same type, with the commas before that "or"; "and" does too, except between two different feelings. A negated amount turns round ("nothing over $50" is up to $50). A negated place or cheap is dropped.

At the end: `cheap` sets a top price only if there is none; a yes removes a `not` with the same type and value; places add their feeling only when no feeling was typed or pressed and it isn't denied. A feeling, color or subject no work could meet goes to `ignored` instead (a denied one stays). Parts keep the order of the text; the same part is said once.

## 5. Amounts
Up to two `compare` phrases (the last counts), one filler before the digits, then a paper size (`A4`), or a number (digits or `numbers`) with `k`, a money sign, a money word or a unit. "in" is a unit only when it touches the number, ends the text, or a mark, `times`, `rangeWords`, axis or trailing word follows.
- number `x` or `by` number: a frame. Without a unit: inches, or cm when a side is over 72. A third number is depth and is dropped.
- number `-`, "to" (or "and" after "between") number: a range. Bare numbers need a sign, a unit, a compare word or both to be 20 or more.
- then an axis word, `+`, a trailing phrase.
- With no unit it is money, if there is a sign, a money word or a compare word and no `counted` word follows. Otherwise it is not an amount.

Numbers are kept in hundredths. mm = in `(n*254+500)/1000`, cm `(n+5)/10`, mm `(n+50)/100`, ft `(n*3048+500)/1000`.
Money: under means at most one cent less, over at least one cent more, around is 80% to 120% (`(n*p+50)/100`), a sum alone is a top price. Lengths: under and over include the length, around is 80% to 120%.
Part values: `max`/`min` cents; size `small`, `tall`, `fit:610x914`, `over:610x914`, `width:-305`, `height:762-`, `long:244-366`; not `color:red`.

## 6. Which works
All hard limits must hold: kinds (any typed one), artists (any), pressed filters, no `not`, and **one single choice** that fits sizes (any), shapes (any), every length, and the prices. With a price limit or `available` that choice must be in stock. Longest side: small to 300 mm, medium to 600. Tall: `h*10 >= w*11`; wide the other way; square: `|w-h|*20 <= longest`. Lengths and frames allow 2 mm; frames may be turned. A denied subject is checked against subjects, title and medium, not the story.
Several pressed feelings: at least one must be tagged. Unknown pressed values count as not pressed.
With soft parts, at least one must be met. Strength:

| Part | Tag | Title | Medium | Artist's words |
|---|---|---|---|---|
| feeling, typed or pressed | 40 | | | 15 (typed only) |
| feeling, from a place | 20 | | | |
| color | 30 | | | |
| subject | 40 | 30 | 30 | 15 |
| whole title | | 100 | | |

A subject takes the first column that matches; for a `wider` subject the key itself, then its `holds` in order (not for medium).
**best**: parts met, strength, in stock, newest, id. **new**: newest, id. **price-up / price-down**: in stock, lowest fitting price (in-stock choices first), then best. 24 a page; the page is brought into range; no results is page 1 of 1.

## 7. Why
Sentences joined by `. `, each with a capital a to z, no final stop:
1. for each place that matched: `Calm, which suits a bedroom`
2. the list, `a`, `a and b` or `a, b, and c`: feelings, colors, size, shapes, `subjectSay` words, the work, lengths, lowest price, top price (a range is said once). The work is `in <medium>`, `with <subjects>`, `called "<title>"`, `by <artist>`: joined by spaces after the kind (`a print with birds`) when a kind was asked for, else separate entries. Pressed filters are said too.
3. `The artist wrote "…"` for the first part met only by the artist's words. A feeling met that way is also in the list, a subject isn't.

Only with nothing else to say, the `not` parts are listed. The size comes from the first choice that fits.
**Quote**: the words around the match joined by single or more spaces and commas, all of them up to 8. In a longer run: the last 8 if the match is among them, else 8 from three words before it; then `notAtEnd` words are taken off the end.

## 8. Alike
Score 4 for each shared feeling, 3 for each shared subject key, 2 for each shared color; 0 is left out. Sorted by score, in stock, newest, id. At most two by one artist first; the others only fill empty places.

## Listing help
`ListingHelp.draft` reads an artist's own words (first 4000 code units) with the same tokens and lexicon, plus the `listing` lists. It never fills in what wasn't said: a price with "around" or "from", a cost ("the frame cost me $40"), a name that isn't the work's, or a year from a photo is left out and asked for. A size without a unit is read as inches, or as the unit used elsewhere in the text, and asked about. `from` has the exact words for each field, and for list entries `choices.0`, `feelings.calm`.
