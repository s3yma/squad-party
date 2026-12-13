// data/outsider/packs.js

export const OUTSIDER_PACKS = [
  {
    id: "food-drink",
    name: "Food & Drink",
    locations: [
      "Coffee Shop",
      "Bakery",
      "Fast Food Restaurant",
      "Rooftop Bar",
      "Street Food Market",
      "Pizza Place",
      "Ice Cream Parlor",
      "Fine Dining Restaurant"
    ],
    questions: [
      "Did you order at a counter or did a waiter come to you?",
      "What did it smell like when you walked in?",
      "Did you eat with your hands or use a fork and knife?",
      "Was it more of a daytime or nighttime visit?",
      "How much did you roughly spend there?",
      "Did you sit indoors or outdoors?",
      "What were you drinking while you were there?",
      "Did you have to wait in a long line?",
      "What were the people around you wearing?",
      "Would you go there on a first date?"
    ]
  },
  {
    id: "travel-transit",
    name: "Travel & Transit",
    locations: [
      "Airport Gate",
      "Train Station",
      "Bus Terminal",
      "Ferry Boat",
      "Subway Car",
      "Hotel Lobby",
      "Gas Station",
      "Taxi Stand"
    ],
    questions: [
      "Did you need a ticket or reservation to be there?",
      "Were you carrying heavy luggage or just a small bag?",
      "How long did you have to wait there?",
      "Were you moving or standing still most of the time?",
      "Could you feel the wind or weather from where you were?",
      "Did you hear any announcements over a speaker?",
      "Were there many tourists around you?",
      "Did you sit down or stay standing?",
      "What time of day were you there?",
      "Who were you traveling with?"
    ]
  },
  {
    id: "city-errands",
    name: "City & Errands",
    locations: [
      "24-Hour Laundromat",
      "Supermarket",
      "Pharmacy",
      "Post Office",
      "Bank Branch",
      "Barber Shop",
      "Bookshop",
      "Hardware Store"
    ],
    questions: [
      "Did you leave carrying a bag or box?",
      "Did you have to talk to someone behind a counter?",
      "How long did your errand take?",
      "Did you pay with cash, card, or coins?",
      "Was it quiet or noisy inside?",
      "Did you go there alone or with someone?",
      "How often do you usually visit a place like that?",
      "Did you have to wait for your turn?",
      "What kind of things were on the shelves?",
      "Were you in a rush when you went there?"
    ]
  },
  {
    id: "fun-leisure",
    name: "Fun & Leisure",
    locations: [
      "Cinema",
      "Bowling Alley",
      "Arcade",
      "Karaoke Bar",
      "Art Museum",
      "Escape Room",
      "Concert Hall",
      "Comedy Club"
    ],
    questions: [
      "Was it loud or quiet inside?",
      "Were the lights bright or dim?",
      "Did you have to buy a ticket at the entrance?",
      "Who did you go there with?",
      "Were you mostly sitting down or moving around?",
      "Did you compete against your friends there?",
      "Were you allowed to take photos or use your phone?",
      "How long did you stay?",
      "Did you eat or drink anything while you were there?",
      "What were you wearing?"
    ]
  }
];

export function getOutsiderImg(locationName) {
  if (!locationName) return "";
  const slug = locationName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  return `assets/outsider/${slug}.png`;
}