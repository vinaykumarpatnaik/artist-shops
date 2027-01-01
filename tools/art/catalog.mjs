// The people and the words of the demo shop. Everyone here is made up.
const day = (month, date, hour) => Date.UTC(2026, month - 1, date, hour);
const original = (sku, width, height, dollars, stock = 1, label = 'Original') => ({ sku, label, width, height, price: dollars * 100, stock, edition: null });
const print = (sku, label, width, height, dollars, edition, stock) => ({ sku, label, width, height, price: dollars * 100, stock, edition });

// The artist who works in every style. To rename them, change this line, run `node tools/art/make.mjs`, and change `credit`
// in web/src/demo/settings.ts and application-demo.yaml. A test fails if the three don't agree.
const everyStyle = 'Vividha Bahuranga';
const everyStyleId = everyStyle.toLowerCase().replace(/ /g, '-');

export const artists = [
  {
    id: 'teodora-vasik', name: 'Teodora Vasik', place: 'Eastport, Maine',
    line: 'Paintings of water, built from a few thousand short marks.',
    story: 'I spent eleven years drawing depth charts for a harbor office. You learn to see the sea as a stack of lines, each one saying how far down the bottom is. When the office closed I kept the habit and lost the numbers. I mix about nine colors in the morning and put them down in short strokes, always along the line of equal depth, never across it. A large painting takes some three thousand strokes and most of a month. My left shoulder can tell you which month. I stop when the water looks as if it would carry on without me.',
  },
  {
    id: 'joaquim-threlfall', name: 'Joaquim Threlfall', place: 'Leith, Scotland',
    line: 'Pen drawings of rooms after everyone has gone to bed.',
    story: 'I drove a night bus for nine years, the 1:40 out to the hospital and back. From the cab you see a lot of lit windows and hardly any people. I started drawing the rooms from memory in the break hut, on the backs of timesheets. I still work at night, at my own kitchen table, with one steel nib and a bottle of black. I never draw the light. I draw everything the light is not touching and leave the paper alone where the lamp is. If I get a line wrong it stays, because the next line has to live with it.',
  },
  {
    id: 'seun-brandvold', name: 'Seun Brandvold', place: 'Savannah, Georgia',
    line: 'Lino blocks of whatever is growing within a mile of the house.',
    story: 'My grandmother kept a seed ledger, and in the margins she drew each plant with a carpenter pencil so she could find it again. I have the ledger. I cannot draw like that, but I can cut. I pick something on my walk, stand it in a jar, and carve it the same day before it droops. Every print is rubbed by hand with the back of a wooden spoon, so no two are equally dark. I leave the little ridges the gouge makes. They are the only record of how fast I was going, and on hot days I go very fast.',
  },
  {
    id: 'hanneke-obuya', name: 'Hanneke Obuya', place: 'Groningen, Netherlands',
    line: 'Flat weavings that start as a grid and lose their patience.',
    story: 'I trained as a railway timetable planner, which is weaving with trains. One winter I bought a secondhand loom because it was cheaper than the heating, and it stood so close to the stove that both were useful. I plan each piece on squared paper, one square for every crossing. Then somewhere around row forty I see something better and stop looking at the paper. My wool comes from two farms and I dye it in the bath, so the blue changes a little from pot to pot. I like cloth that has clearly been argued with. All of it can be touched.',
  },
  {
    id: everyStyleId, name: everyStyle, place: 'Tucson, Arizona',
    line: 'A creator of many colors and styles, working in cut and painted paper.',
    story: 'I am the stand-in teacher at a small school, so on Monday I am woodwork, on Wednesday I am choir and by Friday I am soup. I never got good at one thing. I got quick at beginning. Each month I borrow another way of making and see what it does to paper: a tailor\'s shears, a sign painter\'s colors, a puppet maker\'s joints. I paint the sheets first, in every color I own, and cut without drawing anything. The shapes come out a bit wrong and that is when they start to have a personality. Nothing is glued until whichever class I have that day has voted. The heron won by a mile.',
  },
  {
    id: 'eirlys-nakamba', name: 'Eirlys Nakamba', place: 'Machynlleth, Wales',
    line: 'Hills and weather, made by tearing paper toward me.',
    story: 'I deliver post to forty-one farms, so I see the same hills six days a week and they are never the same color twice. I write the color on my hand: wet slate, old tea, inside of a shell. In the evening I wash big sheets of cotton paper to match and tear them while they are still a little damp. If you pull the sheet toward you, the white middle of the paper shows along the edge. If you push it away, it hides. That one white line does all my drawing for me. I own scissors, but only for parcels.',
  },
];

export const people = [
  { email: 'owner@pretend.example', name: 'Marit Fenwright', role: 'owner', artistId: null },
  ...artists.map(a => ({ email: `${a.id.split('-')[0]}@pretend.example`, name: a.name, role: 'artist', artistId: a.id })),
];

export const works = [
  // Teodora Vasik
  {
    id: 'slack-water-before-six', artistId: 'teodora-vasik', title: 'Slack water before six', kind: 'painting', medium: 'Acrylic on birch panel', year: 2025, width: 900, height: 600,
    words: 'For about twenty minutes the bay stops deciding. I painted the sandbar as I saw it from the fish dock, a long pale bend with the last warm light on it, and let the water get deeper and bluer on both sides.',
    alt: 'A pale sandbar the color of peach curves from left to right between bands of light and deep blue water, all painted in short strokes.',
    feelings: ['calm', 'dreamy'], colors: ['blue', 'white'], subjects: ['water', 'sandbar', 'bay', 'sea', 'morning'], publishedAt: day(2, 11, 15),
    choices: [original('SLACK-01-O', 900, 600, 880, 0), print('SLACK-01-L', 'Large print', 600, 400, 140, 50, 23), print('SLACK-01-S', 'Small print', 300, 200, 48, 150, 96)],
  },
  {
    id: 'the-pull-under-the-pier', artistId: 'teodora-vasik', title: 'The pull under the pier', kind: 'painting', medium: 'Acrylic on birch panel', year: 2026, width: 500, height: 750,
    words: 'There is a post under the old pier where the current turns back on itself. I leaned over the rail with a flashlight in November and the foam was drawing this spiral again and again. I used nearly a whole tube of black.',
    alt: 'Dark navy and black water turning in a spiral, with thin broken lines of pale foam winding in toward the center.',
    feelings: ['moody', 'bold'], colors: ['blue', 'black'], subjects: ['water', 'spiral', 'night', 'foam', 'pier'], publishedAt: day(11, 24, 18),
    choices: [original('PULL-01-O', 500, 750, 720), print('PULL-01-P', 'Print', 400, 600, 110, 60, 41)],
  },
  {
    id: 'pink-sand-two-pools', artistId: 'teodora-vasik', title: 'Pink sand, two pools', kind: 'painting', medium: 'Acrylic on paper', year: 2026, width: 180, height: 130,
    words: 'A small study I made sitting on a cooler with the paper on my knees. The tide had left two pools and one thin stream trying to get back to the sea. The sand really was that pink, for about as long as a sandwich.',
    alt: 'Two blue pools lie in rosy pink sand, and a stream runs from the larger one off the right edge of the picture.',
    feelings: ['calm', 'dreamy'], colors: ['pink', 'blue'], subjects: ['beach', 'sand', 'pools', 'water', 'summer'], publishedAt: day(7, 8, 14),
    choices: [original('POOLS-01-O', 180, 130, 165), print('POOLS-01-P', 'Print', 180, 130, 36, 100, 72)],
  },
  {
    id: 'red-tide-line', artistId: 'teodora-vasik', title: 'Red tide line', kind: 'painting', medium: 'Acrylic on birch panel', year: 2025, width: 500, height: 500,
    words: 'I had a week of only wanting red, so I gave the bay one. The white is the line where two currents meet and refuse to mix. Everything below it is hot and quick, everything above it is cooling down.',
    alt: 'Strokes of bright and dark red sweep across a square, split by one jagged cream line that bends down from the left edge to the bottom.',
    feelings: ['bold', 'moody'], colors: ['red'], subjects: ['water', 'current', 'abstract', 'waves'], publishedAt: day(4, 2, 16),
    choices: [original('REDLINE-01-O', 500, 500, 560), print('REDLINE-01-P', 'Print', 300, 300, 72, 80, 57)],
  },
  // Joaquim Threlfall
  {
    id: 'kitchen-twenty-past-two', artistId: 'joaquim-threlfall', title: 'Kitchen, twenty past two', kind: 'drawing', medium: 'Ink and one yellow wash on paper', year: 2025, width: 300, height: 400,
    words: 'My own kitchen, the night my sister rang from the airport. I had made tea for two out of habit. The letter on the table is a gas bill, but it looks better if you do not know that.',
    alt: 'An ink drawing of a kitchen at night. A hanging lamp lights a round table with a cup and a letter, with two chairs, a shelf, and a moonlit window in shadow.',
    feelings: ['cozy', 'moody'], colors: ['black', 'white', 'yellow'], subjects: ['kitchen', 'lamp', 'table', 'night', 'moon', 'chairs'], publishedAt: day(1, 19, 21),
    choices: [original('KITCHEN-01-O', 300, 400, 420, 0), print('KITCHEN-01-L', 'Large print', 300, 400, 68, 40, 1), print('KITCHEN-01-S', 'Small print', 150, 200, 32, 120, 64)],
  },
  {
    id: 'the-lamp-stays-on', artistId: 'joaquim-threlfall', title: 'The lamp stays on', kind: 'drawing', medium: 'Ink and one yellow wash on paper', year: 2026, width: 130, height: 180,
    words: 'This is the chair at number 14, third stop from the end. Somebody always left the lamp on and a book open, and I never once saw who. I gave the chair a blanket because the winter was long.',
    alt: 'A buttoned armchair in ink with a striped blanket over one arm and an open book on the seat, under the yellow light of a tall reading lamp.',
    feelings: ['cozy', 'calm'], colors: ['black', 'white', 'yellow'], subjects: ['armchair', 'lamp', 'book', 'reading', 'night'], publishedAt: day(10, 6, 20),
    choices: [original('LAMP-01-O', 130, 180, 190), print('LAMP-01-P', 'Print', 130, 180, 28, 100, 81)],
  },
  {
    id: 'stairwell-with-no-one-on-it', artistId: 'joaquim-threlfall', title: 'Stairwell with no one on it', kind: 'drawing', medium: 'Ink and one pale wash on paper', year: 2024, width: 200, height: 500,
    words: 'My first flat had one bulb for four floors. I drew the stairs from the side, as if somebody had sliced the building open. The boots at the bottom belonged to a neighbor I met twice. It took eleven evenings and one new nib.',
    alt: 'A tall ink drawing of a staircase zigzagging up through dark hatching, lit by a single bare bulb, with boots and an umbrella on the floor at the bottom.',
    feelings: ['moody'], colors: ['black', 'white'], subjects: ['stairs', 'light bulb', 'boots', 'umbrella', 'night'], publishedAt: day(3, 17, 22),
    choices: [original('STAIR-01-O', 200, 500, 380), print('STAIR-01-P', 'Print', 200, 500, 64, 50, 29)],
  },
  {
    id: 'bath-blue-paper', artistId: 'joaquim-threlfall', title: 'Bath, blue paper', kind: 'drawing', medium: 'White ink on blue paper', year: 2026, width: 420, height: 297,
    words: 'For once I drew the light and not the dark. White ink is slow and sulks in the pen, which suited a bath. The plant is my aunt\'s and has been in that bathroom longer than the taps have.',
    alt: 'A steaming bathtub drawn in white lines on deep blue paper, beside a window with a moon and stars, a candle on a stool, and a large potted plant.',
    feelings: ['dreamy', 'calm'], colors: ['blue', 'white'], subjects: ['bath', 'bathroom', 'moon', 'window', 'plant', 'night'], publishedAt: day(8, 27, 19),
    choices: [original('BATH-01-O', 420, 297, 460), print('BATH-01-P', 'Print', 297, 210, 54, 75, 48)],
  },
  // Seun Brandvold
  {
    id: 'dahlia-all-elbows', artistId: 'seun-brandvold', title: 'Dahlia, all elbows', kind: 'print', medium: 'Lino print on cotton paper', year: 2026, width: 400, height: 400,
    words: 'A dahlia the size of a dinner plate from the lot behind the tire shop. It had no manners at all, petals pushing in every direction. One block, one red, and a lot of short cuts running away from the middle.',
    alt: 'One huge red dahlia fills a red square, its layered petals outlined and lined with cream cuts that spray outward.',
    feelings: ['bold'], colors: ['red', 'white'], subjects: ['flower', 'dahlia', 'petals', 'garden'], publishedAt: day(9, 3, 13),
    choices: [print('DAHLIA-01-L', 'Hand-pulled print', 400, 400, 120, 45, 19), print('DAHLIA-01-S', 'Small print', 200, 200, 42, 90, 53)],
  },
  {
    id: 'fig-second-proof', artistId: 'seun-brandvold', title: 'Fig, second proof', kind: 'print', medium: 'Two-block lino print on cotton paper', year: 2026, width: 300, height: 400,
    words: 'The fig leans over my neighbor\'s fence, so I consider the low branches shared. Green from one block, brown fruit from another. In this proof the two finally line up. The first proof is lining a drawer.',
    alt: 'A fig branch with large lobed dark green leaves and four brown figs, printed on cream paper with loose gouge marks around the edges.',
    feelings: ['fresh', 'calm'], colors: ['white', 'green'], subjects: ['fig', 'leaves', 'fruit', 'plant', 'branch'], publishedAt: null,
    choices: [print('FIG-01-L', 'Hand-pulled print', 300, 400, 95, 40, 40)],
  },
  {
    id: 'fennel-by-the-ditch', artistId: 'seun-brandvold', title: 'Fennel by the ditch', kind: 'print', medium: 'Three-block lino print on cotton paper', year: 2025, width: 200, height: 200,
    words: 'It comes up by itself where the road floods, and the whole ditch smells of licorice. I cut it on a very yellow evening. The long pale marks in the sky are where I let the gouge run without stopping.',
    alt: 'Four fennel plants with wide seed heads and feathery green leaves stand against a bright yellow sky full of thin pale marks.',
    feelings: ['fresh', 'hopeful'], colors: ['yellow', 'green'], subjects: ['fennel', 'plant', 'seeds', 'wildflower', 'evening'], publishedAt: day(5, 14, 12),
    choices: [print('FENNEL-01-P', 'Hand-pulled print', 200, 200, 58, 60, 34), print('FENNEL-01-C', 'Card-size print', 100, 100, 18, 200, 143)],
  },
  {
    id: 'moonflower-black-block', artistId: 'seun-brandvold', title: 'Moonflower, black block', kind: 'print', medium: 'Two-block lino print on cotton paper', year: 2026, width: 340, height: 500,
    words: 'Moonflowers open at dusk in about the time it takes to boil an egg. I sat out with a headlamp and drew three of them before the moths took over. Everything white here was cut away. Everything black is the block I left alone.',
    alt: 'Three round white flowers with pink centers climb a vine with heart-shaped leaves, cut in white lines out of solid black.',
    feelings: ['moody', 'bold'], colors: ['black', 'white'], subjects: ['flower', 'moonflower', 'vine', 'leaves', 'night', 'garden'], publishedAt: day(10, 29, 23),
    choices: [print('MOON-01-L', 'Hand-pulled print', 340, 500, 135, 35, 22), print('MOON-01-S', 'Small print', 170, 250, 46, 80, 61)],
  },
  // Hanneke Obuya
  {
    id: 'four-fields-and-a-ditch', artistId: 'hanneke-obuya', title: 'Four fields and a ditch', kind: 'textile', medium: 'Handwoven wool on cotton warp', year: 2025, width: 900, height: 1200,
    words: 'The view between two stations, folded flat. Stubble, pasture, plowed earth, something orange I never identified, and the ditch that everybody has to go around. I added the loose stitches last, where I had walked it.',
    alt: 'A woven landscape seen from above, with ochre, cream, green, rust, and brown fields divided by a winding blue ditch and two lines of loose stitching.',
    feelings: ['cozy', 'hopeful'], colors: ['green', 'brown', 'yellow', 'orange'], subjects: ['fields', 'farm', 'landscape', 'river', 'weaving'], publishedAt: day(3, 3, 9),
    choices: [original('FIELDS-01-O', 900, 1200, 900)],
  },
  {
    id: 'nap-side-of-the-sky', artistId: 'hanneke-obuya', title: 'Nap side of the sky', kind: 'textile', medium: 'Handwoven wool on cotton warp', year: 2026, width: 700, height: 700,
    words: 'I made this for the wall above my niece\'s cot. Three clouds, each with its own idea of rain, and a moon that got up too early. She points at the yellow threads, so I kept them in this second one too.',
    alt: 'A blue woven sky with three white clouds, short yellow threads of rain below each one, and a thin yellow moon at the top right.',
    feelings: ['calm', 'playful', 'dreamy'], colors: ['blue', 'white'], subjects: ['clouds', 'moon', 'sky', 'nursery', 'baby', 'rain'], publishedAt: day(6, 9, 8),
    choices: [original('NAP-01-O', 700, 700, 640), print('NAP-01-P', 'Print of the weaving', 300, 300, 45, 100, 77)],
  },
  {
    id: 'ember-runner', artistId: 'hanneke-obuya', title: 'Ember runner', kind: 'textile', medium: 'Handwoven wool on cotton warp', year: 2026, width: 350, height: 1000,
    words: 'Four coals from the stove, each cut down the middle with one half slipped. I wove the halves on different days and did not measure. The gold is the last of a yarn that I cannot dye again, and I have tried.',
    alt: 'A tall woven panel of four split circles in red, orange, gold, and near black, with the left and right halves out of step.',
    feelings: ['bold'], colors: ['red', 'black', 'orange'], subjects: ['circles', 'fire', 'pattern', 'weaving', 'abstract'], publishedAt: day(11, 5, 10),
    choices: [original('EMBER-01-O', 350, 1000, 580)],
  },
  {
    id: 'gray-with-one-mistake', artistId: 'hanneke-obuya', title: 'Gray with one mistake', kind: 'textile', medium: 'Handwoven wool on cotton warp', year: 2026, width: 200, height: 200,
    words: 'Wool from five gray sheep, no dye at all, in squares that nearly match. I reached for the wrong spool in the third row and liked it. A small piece for a narrow bit of wall, or for someone who has had enough color for one day.',
    alt: 'A small woven checkerboard of pale, middle, and dark gray squares with a single bright yellow one.',
    feelings: ['calm'], colors: ['gray', 'white'], subjects: ['squares', 'pattern', 'grid', 'weaving', 'abstract'], publishedAt: day(9, 22, 11),
    choices: [original('GRAY-01-O', 200, 200, 78)],
  },
  // The artist who works in every style
  {
    id: 'three-pears-one-opinion', artistId: everyStyleId, title: 'Three pears, one opinion', kind: 'papercut', medium: 'Cut painted paper', year: 2025, width: 300, height: 300,
    words: 'The two at the back agree with each other about everything. The one in front is leaning because it has heard enough. I cut the pears before lunch and ate the models after, so there is no way to check.',
    alt: 'Three cut-paper pears, yellow, pale green, and dark green, lean together on a red-striped cloth in front of a pink wall.',
    feelings: ['playful', 'fresh'], colors: ['pink', 'green', 'yellow'], subjects: ['pears', 'fruit', 'kitchen', 'food', 'still life'], publishedAt: day(1, 30, 17),
    choices: [original('PEARS-01-O', 300, 300, 240, 0), print('PEARS-01-P', 'Print', 200, 200, 38, 60, 0)],
  },
  {
    id: 'whale-for-a-small-room', artistId: everyStyleId, title: 'Whale for a small room', kind: 'papercut', medium: 'Cut painted paper', year: 2026, width: 500, height: 350,
    words: 'A parent asked for a whale that would fit over a changing table and not frighten anyone. This one is mostly pleased to see the boat. The spots are the scraps from the holes in my paper punch, trimmed by a student with firm views.',
    alt: 'A smiling dark blue cut-paper whale with pale spots swims past a tiny red sailboat and two orange fish under a round yellow sun.',
    feelings: ['playful', 'calm'], colors: ['blue'], subjects: ['whale', 'sea', 'boat', 'fish', 'nursery', 'animals'], publishedAt: day(4, 21, 18),
    choices: [original('WHALE-01-O', 500, 350, 320, 0), print('WHALE-01-L', 'Large print', 500, 350, 75, 80, 46), print('WHALE-01-S', 'Small print', 250, 175, 34, 200, 158)],
  },
  {
    id: 'tomato-season', artistId: everyStyleId, title: 'Tomato season', kind: 'papercut', medium: 'Cut painted paper', year: 2026, width: 250, height: 250,
    words: 'One slice of the first good tomato of the year, much larger than life because that is how it felt. Every seed is its own piece of paper. There are forty-eight, and I dropped the tray once.',
    alt: 'A giant slice of red tomato in cut paper, with six seedy chambers, sits on a cream plate with green leaves and two small tomatoes on a pink table.',
    feelings: ['bold', 'playful', 'fresh'], colors: ['red', 'white', 'pink'], subjects: ['tomato', 'food', 'kitchen', 'summer', 'vegetables'], publishedAt: day(7, 23, 15),
    choices: [original('TOMATO-01-O', 250, 250, 210), print('TOMATO-01-P', 'Print', 250, 250, 44, 100, 69)],
  },
  {
    id: 'heron-in-borrowed-boots', artistId: everyStyleId, title: 'Heron in borrowed boots', kind: 'papercut', medium: 'Cut painted paper', year: 2026, width: 300, height: 600,
    words: 'Herons stand in cold water all day and nobody offers them anything. The boots are from our lost property box, size four. The frog was not planned. A boy in the second row said there had to be a witness.',
    alt: 'A tall gray-blue heron in bright yellow rubber boots stands among bulrushes, watched by a small green frog in the water.',
    feelings: ['playful'], colors: ['green', 'blue'], subjects: ['heron', 'bird', 'boots', 'frog', 'animals', 'pond'], publishedAt: day(12, 3, 16),
    choices: [original('HERON-01-O', 300, 600, 340), print('HERON-01-P', 'Print', 200, 400, 52, 100, 88)],
  },
  // Eirlys Nakamba
  {
    id: 'seven-hills-then-rain', artistId: 'eirlys-nakamba', title: 'Seven hills, then rain', kind: 'papercut', medium: 'Torn washed cotton paper', year: 2025, width: 800, height: 400,
    words: 'From the gate at the top of the last farm you can count seven ridges on a clear day. The rain was coming in from the right and I had about four minutes. I scratched it on at the end with a dinner fork.',
    alt: 'Seven layers of torn blue paper hills, pale at the back and navy in front, with white torn edges and fine rain slanting in from the right.',
    feelings: ['calm', 'moody'], colors: ['blue', 'gray'], subjects: ['hills', 'mountains', 'rain', 'landscape', 'weather'], publishedAt: day(2, 26, 7),
    choices: [original('HILLS-01-O', 800, 400, 690), print('HILLS-01-P', 'Print', 500, 250, 84, 60, 38)],
  },
  {
    id: 'first-light-over-the-quarry', artistId: 'eirlys-nakamba', title: 'First light over the quarry', kind: 'papercut', medium: 'Torn washed cotton paper', year: 2026, width: 300, height: 400,
    words: 'The old slate quarry has steps cut into it big enough for a giant. For a few minutes in October the sun comes up exactly behind the far rim and the pool at the bottom catches it. I was late with the post that day.',
    alt: 'An orange sun rises in a peach sky behind torn-paper quarry ledges that step down in pink, rose, and plum to a small golden pool.',
    feelings: ['hopeful', 'dreamy'], colors: ['orange', 'red', 'pink'], subjects: ['sunrise', 'sun', 'quarry', 'landscape', 'morning'], publishedAt: day(10, 18, 6),
    choices: [original('QUARRY-01-O', 300, 400, 360), print('QUARRY-01-L', 'Large print', 300, 400, 70, 60, 44), print('QUARRY-01-S', 'Small print', 150, 200, 30, 150, 119)],
  },
  {
    id: 'green-lane-in-march', artistId: 'eirlys-nakamba', title: 'Green lane in March', kind: 'papercut', medium: 'Torn washed cotton paper', year: 2026, width: 210, height: 297,
    words: 'The lane to the thirty-second farm, the week the hedges wake up. There is always a strip of grass down the middle that brushes the underside of the van. The yellow bits are celandines, and the van is out of sight, being sensible.',
    alt: 'A cream lane with a grassy middle winds between round green hedges toward bright spring fields and a pale striped sky.',
    feelings: ['fresh', 'hopeful'], colors: ['green', 'white'], subjects: ['lane', 'fields', 'spring', 'hedges', 'trees', 'landscape'], publishedAt: day(3, 28, 8),
    choices: [original('LANE-01-O', 210, 297, 230), print('LANE-01-P', 'Print', 210, 297, 40, 100, 66)],
  },
  {
    id: 'moor-with-the-lights-out', artistId: 'eirlys-nakamba', title: 'Moor with the lights out', kind: 'papercut', medium: 'Torn washed cotton paper', year: 2026, width: 600, height: 600,
    words: 'There was a power cut from here to the coast. One house had a lamp going, and from the top road it was the only thing that told you where the ground stopped. I dyed the browns with real tea, three bags to the cup.',
    alt: 'A night moor in torn black and brown paper under a pale moon, with one small dark house whose window is lit yellow.',
    feelings: ['moody', 'cozy'], colors: ['black', 'brown', 'gray'], subjects: ['moor', 'night', 'moon', 'house', 'landscape'], publishedAt: null,
    choices: [original('MOOR-01-O', 600, 600, 520), print('MOOR-01-P', 'Print', 300, 300, 62, 60, 60)],
  },
];

const nameOf = new Map(artists.map(a => [a.id, a.name]));
export const demo = {
  artists: artists.map(a => ({ ...a, active: true, version: 1 })),
  people,
  works: works.map(({ choices, publishedAt, ...w }) => ({
    id: w.id, artistId: w.artistId, artistName: nameOf.get(w.artistId), title: w.title, kind: w.kind, medium: w.medium, year: w.year,
    words: w.words, image: `art/${w.id}.svg`, alt: w.alt, width: w.width, height: w.height, feelings: w.feelings, colors: w.colors, subjects: w.subjects,
    state: publishedAt ? 'live' : 'draft', publishedAt, version: 1, choices,
  })),
};
