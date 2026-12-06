// Ready-made prompt packs for Snap Judgment. Each prompt is [text, difficulty 1-3].
// Prompts must work anywhere, be safe for any age unless the pack says otherwise, and never ask
// anyone to bother strangers, go on private property, or do anything risky.
// Bingo packs: things to spot and photograph. Short enough to fit a square, common enough to find
// in an hour, and never a person who hasn't agreed to be in the picture.
export const BINGO_PACKS = {
  city: { name: 'City streets', prompts: ['A red door', 'A dog in a coat', 'Street art', 'A bike with a basket', 'A clock', 'A statue', 'Two matching cars', 'A fountain',
    'A spiral stair', 'A yellow flower', 'A bridge', 'A weather vane', 'A blue sign', 'A cat in a window', 'The number 42', 'A flag', 'A bench with a view', 'A round window', 'A tree taller than a house', 'Something upside down'] },
  park: { name: 'Park', prompts: ['A feather', 'A leaf bigger than a hand', 'A bird on the ground', 'A tree you can hug', 'Something red that grew', 'A bench', 'A dog', 'A puddle or pond',
    'A pine cone or seed', 'A stick shaped like a letter', 'A smooth stone', 'A flower', 'A bridge or stepping stone', 'A bug', 'A cloud shaped like an animal', 'A path that forks', 'Moss', 'A nest or a hole', 'A shadow of your team', 'Something that floats'] },
  neighborhood: { name: 'Neighborhood', prompts: ['A blue front door', 'A garden gnome', 'A house number over 100', 'A mailbox', 'A basketball hoop', 'A porch swing or chair', 'A cat', 'A bike',
    'A wreath or door sign', 'A chimney', 'A fire hydrant', 'A fence you can see through', 'Wind chimes', 'A flag', 'A bird feeder', 'A car the same color as a teammate\'s shirt', 'A street sign with a name on it', 'A tree in bloom or in color', 'A stone wall', 'A window box'] },
  team: { name: 'Team day', prompts: ['A team selfie with a landmark', 'A coffee cup', 'The company color in the wild', 'A door that says Push', 'Something older than the company', 'A sign with a typo', 'A dog', 'A bike rack',
    'Public art', 'A clock', 'A reflection of all of you', 'A staircase', 'Something round', 'A plant growing where it should not', 'The tallest thing nearby', 'A map', 'A bench', 'Something yellow', 'A number above 500', 'A bridge or tunnel'] },
};
export const PACKS = {
  friends: { name: 'Friends', prompts: [
    ['Your whole team off the ground at once', 2], ['The worst parking job you can find', 1], ['Something older than all of you put together', 2],
    ['Recreate a famous album cover', 3], ['A sign that could be your team name', 1], ['Everyone squeezed into the smallest space you can find', 2],
    ['Something that looks like a face', 1], ['Your best action-movie poster', 3], ['The most suspicious-looking tree', 1],
    ['A reflection with all of you in it', 2], ['Something exactly the color of one teammate\'s shirt', 1], ['A team photo the camera person is also in, with no selfie', 3],
  ] },
  family: { name: 'Family', prompts: [
    ['Everyone on your team making the same silly face', 1], ['Something taller than your tallest teammate', 1], ['A leaf bigger than a hand', 1],
    ['Your team spelling a word with your bodies', 3], ['Something with wheels that is not a car', 1], ['The youngest teammate being the boss', 2],
    ['Three different things that are red', 1], ['Everyone jumping at the same time', 2], ['A hiding spot with someone almost hidden in it', 2],
    ['Something that makes a noise', 1], ['Your team as statues', 2], ['The best view you can find', 1],
  ] },
  icebreaker: { name: 'Ice breaker', prompts: [
    ['Everyone pointing at the person who traveled farthest to be here', 1], ['Your team in order of height', 1], ['Something that reminds a teammate of home', 2],
    ['Everyone holding up fingers for how many siblings they have', 1], ['A team handshake, mid-shake', 2], ['An object every one of you owns', 2],
    ['The teammate with the best hidden talent, showing it', 3], ['Your team name, made out of things you found', 3], ['Everyone doing their morning face', 1],
    ['Something none of you has ever noticed here before', 2], ['Your team as a band on tour', 2], ['A high five between the two people who met most recently', 1],
  ] },
  teamday: { name: 'Team day', prompts: [
    ['Your team\'s new logo, found in the wild', 2], ['A meeting that should have been an email, acted out', 2], ['Everyone showing how the last project felt', 1],
    ['Something that works better than it looks', 1], ['Your stock-photo business handshake', 1], ['The team in order of who joined first', 1],
    ['A place that would make a better office', 2], ['Your team launching something', 3], ['The org chart, acted out', 3],
    ['Something that needs a quick fix', 1], ['Everyone celebrating a win in slow motion', 2], ['A door, a window and a team that fits the frame', 2],
  ] },
  holiday: { name: 'Holiday gathering', prompts: [
    ['The oldest and youngest on your team, together', 1], ['Something that looks like the season', 1], ['Your team\'s holiday card photo', 2],
    ['Everyone showing how full they are', 1], ['A decoration you did not put up', 1], ['Three generations in one picture, or your best fake of it', 3],
    ['Something you are thankful for', 1], ['The coziest spot you can find outdoors', 2], ['Your team as a snow globe scene', 3],
    ['Everyone wearing something borrowed from a teammate', 2], ['The best lights or the best leaves', 1], ['A toast, with whatever you have', 1],
  ] },
  date: { name: 'Just two of you', prompts: [
    ['A photo of both of you with no selfie arm', 2], ['Something that reminds you of how you met', 2], ['The other person\'s best side, according to them', 1],
    ['A place you would come back to', 1], ['Recreate a movie poster with two people', 3], ['Something each of you would never buy', 1],
    ['Your shadows doing something you are not', 2], ['The best bench in the neighborhood, with you on it', 1], ['Something tiny, photographed like it is huge', 2],
    ['Both of you reflected in something', 2], ['A door you both wonder about', 1], ['Your album cover as a duo', 3],
  ] },
};

const xml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// A prompt drawn as a picture, so every screen that shows a hunt photo can show a prompt too.
export function promptCard(text, n = 0) {
  const COLORS = ['#e8590c', '#0039a6', '#00933c', '#6f42c1', '#0f8b8d', '#d63384', '#111111'];
  const words = String(text).trim().split(/\s+/), lines = [];
  const perLine = text.length > 70 ? 20 : text.length > 40 ? 16 : 13;
  for (const w of words) {
    if (lines.length && (lines[lines.length - 1] + ' ' + w).length <= perLine) lines[lines.length - 1] += ' ' + w; else lines.push(w);
  }
  const size = Math.min(92, Math.floor(820 / (perLine * 0.58)), Math.floor(560 / (lines.length * 1.15)));
  const top = 400 - ((lines.length - 1) * size * 1.15) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 800" width="1000" height="800"><rect width="1000" height="800" fill="${COLORS[n % COLORS.length]}"/>
<text x="500" text-anchor="middle" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-weight="800" font-size="${size}" fill="#fff">${lines.map((l, i) => `<tspan x="500" y="${Math.round(top + i * size * 1.15 + size * 0.35)}">${xml(l)}</tspan>`).join('')}</text></svg>`;
}
