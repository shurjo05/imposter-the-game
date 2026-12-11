import { wordKeys } from './variants';
import type { WordPair } from './types';

/**
 * Curated NARROW concept groups: words that "feel the same" to players
 * (Tinder and Hinge, not "apps"). Members are matched through wordKeys, so
 * plurals and spelling variants work. Extend freely; keep groups narrow.
 */
export const CONCEPT_GROUPS: Record<string, string[]> = {
  'dating-apps': ['tinder', 'hinge', 'bumble', 'grindr', 'okcupid', 'raya', 'match.com', 'coffee meets bagel'],
  'caffeinated-drinks': ['coffee', 'espresso', 'latte', 'cappuccino', 'red bull', 'monster energy', 'energy drink', 'cold brew', 'americano', 'macchiato'],
  'tea-types': ['green tea', 'black tea', 'chai', 'matcha', 'earl grey', 'oolong', 'herbal tea', 'iced tea', 'masala chai'],
  'streaming-services': ['netflix', 'hulu', 'disney+', 'hbo max', 'prime video', 'peacock', 'apple tv+', 'paramount+', 'crunchyroll'],
  'music-streaming': ['spotify', 'apple music', 'tidal', 'pandora', 'deezer', 'soundcloud', 'youtube music'],
  'social-media': ['instagram', 'facebook', 'twitter', 'snapchat', 'tiktok', 'reddit', 'linkedin', 'pinterest', 'threads', 'bluesky', 'tumblr'],
  'messaging-apps': ['whatsapp', 'telegram', 'signal', 'imessage', 'messenger', 'wechat', 'viber', 'discord'],
  'fast-food-chains': ['mcdonalds', "mcdonald's", 'burger king', 'wendys', "wendy's", 'kfc', 'taco bell', 'subway', 'chick-fil-a', 'popeyes', 'five guys', 'in-n-out'],
  'pizza-chains': ['dominos', "domino's", 'pizza hut', 'papa johns', 'little caesars'],
  'coffee-chains': ['starbucks', 'dunkin', 'costa', 'tim hortons', 'peets', 'caffe nero'],
  'ride-sharing': ['uber', 'lyft', 'ola', 'grab', 'bolt', 'didi'],
  'food-delivery-apps': ['doordash', 'uber eats', 'grubhub', 'zomato', 'swiggy', 'deliveroo', 'just eat', 'postmates'],
  'sodas': ['coke', 'coca-cola', 'pepsi', 'sprite', 'fanta', '7up', 'dr pepper', 'mountain dew', 'root beer', 'thums up', 'limca'],
  'big-cats': ['lion', 'tiger', 'leopard', 'jaguar', 'cheetah', 'panther', 'cougar', 'snow leopard'],
  'canines': ['dog', 'wolf', 'fox', 'coyote', 'jackal', 'dingo'],
  'bears': ['grizzly', 'polar bear', 'panda', 'black bear', 'koala bear', 'teddy bear'],
  'primates': ['gorilla', 'chimpanzee', 'orangutan', 'monkey', 'baboon', 'gibbon'],
  'smartphone-brands': ['iphone', 'samsung galaxy', 'pixel', 'oneplus', 'xiaomi', 'huawei', 'nokia', 'motorola'],
  'game-consoles': ['playstation', 'xbox', 'nintendo switch', 'wii', 'game boy', 'sega genesis', 'steam deck', 'ps5'],
  'superheroes-marvel': ['iron man', 'captain america', 'thor', 'hulk', 'black widow', 'spider-man', 'black panther', 'hawkeye', 'doctor strange', 'ant-man'],
  'superheroes-dc': ['batman', 'superman', 'wonder woman', 'flash', 'aquaman', 'green lantern', 'cyborg'],
  'cricket-terms': ['wicket', 'bouncer', 'yorker', 'googly', 'sixer', 'duck', 'lbw', 'maiden over', 'googly', 'innings'],
  'cricket-formats': ['test match', 't20', 'odi', 'ipl', 'ashes'],
  'desi-sweets': ['gulab jamun', 'jalebi', 'rasgulla', 'laddu', 'barfi', 'kaju katli', 'rasmalai', 'halwa', 'peda', 'sandesh'],
  'desi-street-food': ['pani puri', 'bhel puri', 'vada pav', 'samosa', 'chaat', 'pav bhaji', 'dahi puri', 'golgappa', 'kachori'],
  'indian-breads': ['naan', 'roti', 'paratha', 'chapati', 'puri', 'kulcha', 'bhatura', 'dosa'],
  'bollywood-actors': ['shah rukh khan', 'salman khan', 'aamir khan', 'amitabh bachchan', 'hrithik roshan', 'ranbir kapoor', 'ranveer singh', 'akshay kumar'],
  'bollywood-actresses': ['deepika padukone', 'priyanka chopra', 'alia bhatt', 'katrina kaif', 'kareena kapoor', 'aishwarya rai'],
  'hangover-illness': ['hangover', 'headache', 'nausea', 'migraine', 'dehydration'],
  'common-cold-flu': ['cold', 'flu', 'cough', 'sore throat', 'sneeze', 'runny nose'],
  'music-genres': ['rock', 'pop', 'jazz', 'hip hop', 'country', 'metal', 'punk', 'blues', 'reggae', 'edm', 'k-pop'],
  'string-instruments': ['guitar', 'violin', 'cello', 'viola', 'harp', 'banjo', 'ukulele', 'sitar', 'mandolin', 'double bass'],
  'keyboard-instruments': ['piano', 'organ', 'synthesizer', 'accordion', 'harpsichord', 'keyboard', 'keytar'],
  'brass-instruments': ['trumpet', 'trombone', 'tuba', 'french horn', 'cornet', 'bugle'],
  'woodwind-instruments': ['flute', 'clarinet', 'oboe', 'bassoon', 'saxophone', 'piccolo', 'recorder'],
  'ball-sports': ['football', 'basketball', 'baseball', 'volleyball', 'rugby', 'handball', 'water polo', 'softball'],
  'racquet-sports': ['tennis', 'badminton', 'squash', 'table tennis', 'ping pong', 'racquetball', 'pickleball'],
  'winter-sports': ['skiing', 'snowboarding', 'ice hockey', 'curling', 'figure skating', 'luge', 'bobsled'],
  'water-sports': ['swimming', 'surfing', 'kayaking', 'diving', 'rowing', 'water skiing', 'snorkeling', 'paddleboarding'],
  'combat-sports': ['boxing', 'wrestling', 'judo', 'karate', 'taekwondo', 'mma', 'kickboxing', 'fencing'],
  'alcoholic-spirits': ['vodka', 'whiskey', 'rum', 'gin', 'tequila', 'brandy', 'scotch', 'bourbon', 'cognac'],
  'beers': ['lager', 'ipa', 'stout', 'pilsner', 'ale', 'porter', 'budweiser', 'heineken', 'corona', 'guinness', 'kingfisher'],
  'wines': ['merlot', 'chardonnay', 'pinot noir', 'cabernet', 'rose', 'prosecco', 'champagne', 'riesling'],
  'cocktails': ['margarita', 'mojito', 'martini', 'cosmopolitan', 'old fashioned', 'negroni', 'daiquiri', 'pina colada', 'manhattan', 'mimosa'],
  'dorm-life': ['dorm', 'roommate', 'resident advisor', 'dining hall', 'quad', 'rush week', 'common room'],
  'exams': ['midterm', 'final exam', 'quiz', 'pop quiz', 'sat', 'gre', 'viva', 'mock exam'],
  'school-supplies': ['pencil', 'eraser', 'ruler', 'protractor', 'notebook', 'highlighter', 'binder', 'compass'],
  'academic-degrees': ['bachelor', 'master', 'phd', 'doctorate', 'associate degree', 'diploma'],
  'planets': ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'],
  'greek-gods': ['zeus', 'hera', 'poseidon', 'athena', 'apollo', 'artemis', 'hades', 'ares', 'hermes'],
  'norse-gods': ['odin', 'loki', 'freya', 'balder', 'tyr', 'heimdall'],
  'pasta-shapes': ['spaghetti', 'penne', 'fusilli', 'linguine', 'macaroni', 'ravioli', 'lasagna', 'fettuccine', 'rigatoni'],
  'cheeses': ['cheddar', 'mozzarella', 'parmesan', 'brie', 'gouda', 'feta', 'swiss cheese', 'camembert', 'paneer'],
  'citrus-fruits': ['lemon', 'lime', 'orange', 'grapefruit', 'tangerine', 'mandarin', 'clementine', 'pomelo'],
  'berries': ['strawberry', 'blueberry', 'raspberry', 'blackberry', 'cranberry', 'gooseberry'],
  'ice-cream-flavors': ['vanilla', 'chocolate', 'strawberry ice cream', 'mint chip', 'rocky road', 'pistachio', 'butterscotch'],
  'chocolate-bars': ['snickers', 'twix', 'kitkat', 'mars bar', 'bounty', 'milky way', 'dairy milk', 'toblerone', 'hersheys'],
  'breakfast-cereals': ['cornflakes', 'cheerios', 'frosted flakes', 'lucky charms', 'froot loops', 'weetabix', 'muesli'],
  'sushi-types': ['nigiri', 'maki', 'sashimi', 'temaki', 'uramaki'],
  'mexican-food': ['taco', 'burrito', 'quesadilla', 'enchilada', 'nachos', 'fajita', 'tamale'],
  'search-engines': ['google', 'bing', 'duckduckgo', 'yahoo', 'baidu'],
  'web-browsers': ['chrome', 'firefox', 'safari', 'edge', 'opera', 'brave'],
  'tech-giants': ['apple', 'microsoft', 'google', 'amazon', 'meta', 'nvidia'],
  'operating-systems': ['windows', 'macos', 'linux', 'android', 'ios', 'ubuntu', 'chromeos'],
  'programming-languages': ['python', 'javascript', 'java', 'c++', 'c#', 'rust', 'go', 'ruby', 'swift', 'kotlin', 'typescript'],
  'ai-chatbots': ['chatgpt', 'claude', 'gemini', 'copilot', 'grok', 'perplexity'],
  'video-games-franchises': ['minecraft', 'fortnite', 'mario', 'zelda', 'pokemon', 'call of duty', 'fifa', 'gta', 'roblox'],
  'board-games': ['monopoly', 'scrabble', 'chess', 'checkers', 'risk', 'clue', 'catan', 'trivial pursuit', 'ludo'],
  'card-games': ['poker', 'blackjack', 'bridge', 'rummy', 'solitaire', 'uno', 'go fish', 'hearts'],
  'harry-potter-houses': ['gryffindor', 'slytherin', 'hufflepuff', 'ravenclaw'],
  'disney-princesses': ['cinderella', 'snow white', 'ariel', 'belle', 'jasmine', 'mulan', 'rapunzel', 'moana', 'elsa'],
  'pixar-films': ['toy story', 'finding nemo', 'up', 'cars', 'inside out', 'coco', 'ratatouille', 'wall-e'],
  'us-presidents': ['lincoln', 'washington', 'obama', 'trump', 'biden', 'kennedy', 'roosevelt', 'reagan', 'nixon'],
  'car-brands': ['toyota', 'honda', 'ford', 'bmw', 'mercedes', 'audi', 'tesla', 'volkswagen', 'ferrari', 'lamborghini'],
  'airlines': ['delta', 'united', 'emirates', 'lufthansa', 'qantas', 'air india', 'ryanair', 'southwest', 'jetblue'],
  'luxury-fashion': ['gucci', 'prada', 'chanel', 'louis vuitton', 'hermes', 'versace', 'dior', 'balenciaga'],
  'sneaker-brands': ['nike', 'adidas', 'puma', 'reebok', 'converse', 'vans', 'new balance', 'jordans'],
  'ecommerce-sites': ['amazon', 'ebay', 'etsy', 'alibaba', 'flipkart', 'walmart', 'shopify'],
  'payment-apps': ['venmo', 'paypal', 'cash app', 'zelle', 'apple pay', 'google pay', 'paytm'],
  'gym-exercises': ['squat', 'deadlift', 'bench press', 'pull-up', 'push-up', 'plank', 'lunge', 'burpee'],
  'yoga-poses': ['downward dog', 'warrior', 'cobra', 'child pose', 'tree pose', 'lotus pose'],
  'dance-styles': ['salsa', 'tango', 'waltz', 'ballet', 'breakdancing', 'bhangra', 'garba', 'bachata', 'hip hop dance'],
  'weddings': ['bride', 'groom', 'bridesmaid', 'best man', 'wedding ring', 'honeymoon', 'reception', 'sangeet', 'mehendi'],
  'indian-festivals': ['diwali', 'holi', 'navratri', 'eid', 'raksha bandhan', 'durga puja', 'ganesh chaturthi', 'onam'],
  'western-holidays': ['christmas', 'easter', 'halloween', 'thanksgiving', 'valentines day', 'new years eve'],
  'seasons': ['spring', 'summer', 'autumn', 'fall', 'winter'],
  'weather-events': ['hurricane', 'tornado', 'blizzard', 'typhoon', 'monsoon', 'thunderstorm', 'drought', 'heatwave'],
  'currencies': ['dollar', 'euro', 'pound', 'yen', 'rupee', 'yuan', 'franc', 'peso'],
  'bank-cards': ['visa', 'mastercard', 'american express', 'discover', 'rupay'],
  'shopping-chains': ['target', 'costco', 'ikea', 'walmart', 'tesco', 'aldi', 'lidl', 'big bazaar'],
  'medical-specialists': ['cardiologist', 'dermatologist', 'neurologist', 'pediatrician', 'orthopedist', 'oncologist', 'radiologist'],
  'kitchen-appliances': ['microwave', 'toaster', 'blender', 'oven', 'dishwasher', 'air fryer', 'kettle', 'mixer grinder'],
  'knife-types': ['cleaver', 'paring knife', 'bread knife', 'butter knife', 'chef knife', 'steak knife'],
  'office-meetings': ['standup', 'all-hands', 'one on one', 'brainstorm', 'sprint planning', 'retrospective'],
  'video-call-apps': ['zoom', 'google meet', 'microsoft teams', 'skype', 'facetime', 'webex'],
  'tv-sitcoms': ['friends', 'seinfeld', 'the office', 'how i met your mother', 'big bang theory', 'brooklyn nine-nine', 'parks and recreation'],
};

let reverse: Map<string, string[]> | null = null;

function reverseIndex(): Map<string, string[]> {
  if (reverse) return reverse;
  const map = new Map<string, string[]>();
  for (const [group, members] of Object.entries(CONCEPT_GROUPS)) {
    for (const m of members) {
      for (const k of wordKeys(m)) {
        const list = map.get(k);
        if (!list) map.set(k, [group]);
        else if (!list.includes(group)) list.push(group);
      }
    }
  }
  reverse = map;
  return map;
}

/** Concept groups a single word belongs to. */
export function conceptGroupsForWord(word: string): string[] {
  const idx = reverseIndex();
  const groups = new Set<string>();
  for (const k of wordKeys(word)) for (const g of idx.get(k) ?? []) groups.add(g);
  return [...groups];
}

/** `tag:<t>` for each tag plus `concept:<group>` for every group either word is in. */
export function conceptKeys(pair: Pick<WordPair, 'wordA' | 'wordB' | 'conceptTags'>): string[] {
  const out = new Set<string>();
  for (const t of pair.conceptTags) {
    const tag = t.trim().toLowerCase();
    if (tag) out.add(`tag:${tag}`);
  }
  for (const g of conceptGroupsForWord(pair.wordA)) out.add(`concept:${g}`);
  for (const g of conceptGroupsForWord(pair.wordB)) out.add(`concept:${g}`);
  return [...out];
}
