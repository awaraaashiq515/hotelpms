// Shared Hotel AI Concierge Engine & Knowledge Base

export interface HotelKnowledge {
  hotelName: string;
  wifiName: string;
  wifiPassword: string;
  breakfastTime: string;
  roomServiceHours: string;
  poolHours: string;
  gymHours: string;
  spaHours: string;
  checkoutTime: string;
  lateCheckoutPolicy: string;
  conciergePhone: string;
  doctorOnCall: string;
}

export interface ChatAction {
  type: 
    | 'HOUSEKEEPING_CREATED' 
    | 'MAINTENANCE_CREATED' 
    | 'ROOM_SERVICE_MENU' 
    | 'SPA_RECOMMENDED' 
    | 'CAB_BOOKING_PREPARED' 
    | 'LATE_CHECKOUT_ELIGIBLE' 
    | 'DND_ACTIVATED' 
    | 'MEDICAL_ASSISTANCE_ALERT'
    | 'STAFF_REQUEST';
  ticketNo?: string;
  title: string;
  description: string;
  status?: string;
  ref?: string;
}

export interface ChatMessage {
  id: string;
  role: 'assistant' | 'user' | 'system';
  content: string;
  time: string;
  senderName?: string;
  action?: ChatAction;
  quickReplies?: string[];
  isStaffReply?: boolean;
}

export interface HotelSession {
  id: string;
  room: string;
  roomType: string;
  guest: string;
  guestPhone: string;
  tier: 'Gold Loyalty' | 'Platinum VIP' | 'Silver Member' | 'Regular';
  checkIn: string;
  checkOut: string;
  status: 'ACTIVE' | 'RESOLVED' | 'URGENT';
  lastMsg: string;
  time: string;
  unreadCount: number;
  history: ChatMessage[];
  coPilotDraft?: string;
}

export interface AIConciergeResponse {
  reply: string;
  intent: 
    | 'HOUSEKEEPING' 
    | 'MAINTENANCE' 
    | 'ROOM_SERVICE' 
    | 'SPA' 
    | 'TRANSPORT' 
    | 'CHECKOUT' 
    | 'FAQ' 
    | 'GREETING' 
    | 'DND' 
    | 'EMERGENCY' 
    | 'RECOMMENDATIONS' 
    | 'GENERAL_HINDI' 
    | 'GENERAL';
  action?: ChatAction;
  quickReplies: string[];
  sentiment: 'POSITIVE' | 'NEUTRAL' | 'URGENT';
}

/**
 * Nothing is assumed about a hotel. An empty field means "not entered", and the concierge says it
 * will check with the front desk. (Audit 24 Dec 2026: every hotel's guests were told the Wi-Fi
 * password, pool, spa and room prices of an invented "OrderMint Grand Luxury Resort".)
 */
export const DEFAULT_KNOWLEDGE: HotelKnowledge = {
  hotelName: '', wifiName: '', wifiPassword: '', breakfastTime: '', roomServiceHours: '', poolHours: '',
  gymHours: '', spaHours: '', checkoutTime: '', lateCheckoutPolicy: '', conciergePhone: '', doctorOnCall: '',
};

/** Matches whole words only ("ac" must not match "place"); Hindi script is matched as written. */
function has(q: string, words: string): boolean {
  return words.split('|').some((w) =>
    /[^\x00-\x7f]/.test(w)
      ? q.includes(w)
      : new RegExp(`(^|[^a-z0-9])(?:${w})(?![a-z0-9])`).test(q));
}

const HINDI = 'chahiye|chaiye|karo|kardo|kar do|bhejo|bhej do|kahan|kaha|hai|kitne|baje|madad|theek|nahi|mujhe|mera|kya';

/**
 * Understands the common guest requests without any outside AI service. Replies only state what the
 * server does with the request: the caller records `action` and replaces the reply if that fails.
 */
export function processHotelConciergeQuery(
  rawMessage: string,
  guestName: string = 'Guest',
  roomNumber: string = '',
  knowledge: HotelKnowledge = DEFAULT_KNOWLEDGE,
  preferredLanguage: string = 'en',
): AIConciergeResponse {
  const q = ` ${String(rawMessage || '').toLowerCase().trim()} `;
  const hi = preferredLanguage === 'hi' || /[\u0900-\u097f]/.test(q);
  const say = (en: string, hindi: string) => (hi ? hindi : en);
  const room = `Room ${roomNumber}`;
  const desk = knowledge.conciergePhone
    ? say(` You can also call the front desk: ${knowledge.conciergePhone}.`, ` आप फ्रंट डेस्क को भी कॉल कर सकते हैं: ${knowledge.conciergePhone}.`)
    : '';
  const staffAction = (type: ChatAction['type'], title: string): ChatAction => ({ type, title, description: `${room} · ${guestName}`, status: 'PENDING' });
  /** A fact the hotel has entered, or an honest "I will ask". */
  const fact = (intent: AIConciergeResponse['intent'], label: string, value: string, quickReplies: string[]): AIConciergeResponse =>
    value
      ? { reply: `${label}: ${value}`, intent, quickReplies, sentiment: 'POSITIVE' }
      : {
          reply: say(`I don't have the ${label.toLowerCase()} details here, so I have passed your question to the front desk.${desk}`, `${label} की जानकारी मेरे पास नहीं है, इसलिए आपका सवाल फ्रंट डेस्क को भेज दिया है।${desk}`),
          intent, action: staffAction('STAFF_REQUEST', `Question: ${label}`), quickReplies, sentiment: 'NEUTRAL',
        };

  // 1. Emergencies always come first and never depend on the AI service
  if (has(q, 'doctor|medical|medicine|hospital|emergency|chest pain|pain|headache|fever|sick|vomiting|bleeding|unconscious|ambulance|dawa|dawai|bimar|fire|smoke|aag|डॉक्टर|दवा|दवाई|बीमार|बुखार|दर्द|आग|एम्बुलेंस')) {
    return {
      reply: say(
        `I have sent an urgent alert to the front desk for ${room}. If this is an emergency, please do not wait for a reply here: call 112 now (108 for an ambulance).${knowledge.doctorOnCall ? ` Doctor: ${knowledge.doctorOnCall}.` : ''}${desk}`,
        `${room} के लिए फ्रंट डेस्क को तुरंत सूचना भेज दी है। अगर इमरजेंसी है तो यहाँ जवाब का इंतज़ार न करें: अभी 112 पर कॉल करें (एम्बुलेंस के लिए 108)।${desk}`),
      intent: 'EMERGENCY', action: staffAction('MEDICAL_ASSISTANCE_ALERT', 'URGENT: guest needs help'),
      quickReplies: [say('Contact front desk', 'फ्रंट डेस्क')], sentiment: 'URGENT',
    };
  }

  // 2. Something is broken
  const wifi = has(q, 'wifi|wi-fi|wi fi|internet|वाईफाई|इंटरनेट');
  const broken = has(q, "not working|isn't working|is not|won't|doesn't|does not|broken|slow|problem|issue|kharab|khrab|band hai|nahi chal|nahi aa|theek karo|theek kar do|thik karo|repair|fix|stuck|jam|leaking|leak|leakage|खराब|ठीक|काम नहीं");
  const drinkingWater = has(q, 'drink|drinking|bottle|bottles|flask|glass|pine ka|mineral|बोतल');
  let issue = '';
  if (has(q, 'ac|a/c|aircon|air conditioner|air conditioning|cooling|heater|एसी')) issue = 'AC / heating';
  else if (has(q, 'geyser|shower|flush|tap|sink|drain|toilet blocked|plumbing|plumber|leak|leakage|leaking|गीजर|नल') || (has(q, 'hot water|garam pani') && !drinkingWater)) issue = 'Bathroom / hot water';
  else if (has(q, 'tv|television|tv remote|टीवी')) issue = 'TV';
  else if (has(q, 'key card|keycard|door lock|lock|locker')) issue = 'Door lock / key card';
  else if (has(q, 'light|lights|bulb|fan|switch|socket|electricity|power|bijli|बिजली|लाइट|पंखा')) issue = 'Electrical';
  else if (wifi && broken) issue = 'Wi-Fi';
  else if (broken && has(q, 'window|door|bed|chair|table|kettle|fridge|phone|remote|darwaza|दरवाजा')) issue = 'Room repair';
  if (issue) {
    return {
      reply: say(`I am sorry about the ${issue} problem. I have raised a maintenance ticket for ${room} and our team can see it now.${desk}`, `असुविधा के लिए क्षमा करें। ${room} के लिए मेंटेनेंस टिकट (${issue}) दर्ज कर दिया है और हमारी टीम को दिख रहा है।${desk}`),
      intent: 'MAINTENANCE', action: { type: 'MAINTENANCE_CREATED', title: `Maintenance: ${issue}`, description: `${room} · ${guestName}`, status: 'OPEN' },
      quickReplies: [say('Contact front desk', 'फ्रंट डेस्क')], sentiment: 'URGENT',
    };
  }

  // 3. Housekeeping
  let item = '';
  if (has(q, 'pool towel|pool towels|towel|towels|tauliya|तौलिया')) item = 'Towels';
  else if (has(q, 'water|water bottle|water bottles|pani|mineral water|पानी')) item = 'Drinking water';
  else if (has(q, 'pillow|pillows|takia|blanket|blankets|kambal|quilt|duvet|bedsheet|bedsheets|bed sheet|linen|chadar|mattress|extra bed|तकिया|कंबल|चादर')) item = 'Pillows / bedding';
  else if (has(q, 'soap|shampoo|toiletries|toiletry|dental kit|shaving kit|toothbrush|toothpaste|toilet paper|tissue|tissues|lotion|slippers|hair dryer|hairdryer|साबुन')) item = 'Toiletries';
  else if (has(q, 'iron|ironing|istri|laundry|dry clean|dry cleaning|dhobi|kapde|clothes|इस्त्री|कपड़े')) item = 'Iron / laundry';
  else if (has(q, 'tea bags|tea bag|coffee sachet|coffee sachets|sugar|kettle|hanger|hangers|ice|ice bucket')) item = 'Room supplies';
  else if (has(q, 'clean|cleaning|cleaned|saaf|safai|housekeeping|sweep|mop|dustbin|trash|garbage|turn-down|turndown|सफाई|साफ')) item = 'Room cleaning';
  if (item) {
    return {
      reply: say(`I have sent your request (${item}) for ${room} to housekeeping.`, `${room} के लिए आपका अनुरोध (${item}) हाउसकीपिंग को भेज दिया है।`),
      intent: 'HOUSEKEEPING', action: { type: 'HOUSEKEEPING_CREATED', title: `Housekeeping: ${item}`, description: `${room} · ${guestName}`, status: 'PENDING' },
      quickReplies: [say('Need anything else', 'कुछ और चाहिए'), say('Contact front desk', 'फ्रंट डेस्क')], sentiment: 'POSITIVE',
    };
  }

  // 4. Requests a person at the front desk completes
  const forDesk = (intent: AIConciergeResponse['intent'], type: ChatAction['type'], title: string, en: string, hindi: string): AIConciergeResponse => ({
    reply: say(`I have sent your request to the front desk: ${en}. They will confirm it with you.${desk}`, `आपका अनुरोध फ्रंट डेस्क को भेज दिया है: ${hindi}। वे आपसे पुष्टि करेंगे।${desk}`),
    intent, action: staffAction(type, title), quickReplies: [say('Contact front desk', 'फ्रंट डेस्क')], sentiment: 'NEUTRAL',
  });
  if (has(q, 'dnd|do not disturb|dont disturb|disturb mat')) {
    return {
      reply: say(`${room} is now marked "Do Not Disturb". Tell the front desk when you want it removed.`, `${room} पर अब "Do Not Disturb" लगा दिया है। हटाने के लिए फ्रंट डेस्क को बताएं।`),
      intent: 'DND', action: { type: 'DND_ACTIVATED', title: 'Do Not Disturb is on', description: room }, quickReplies: [say('Contact front desk', 'फ्रंट डेस्क')], sentiment: 'POSITIVE',
    };
  }
  if (has(q, 'wake up|wake-up|wakeup|wake me|alarm|utha dena|jaga dena')) return forDesk('GENERAL', 'STAFF_REQUEST', 'Wake-up call request', 'a wake-up call', 'वेक-अप कॉल');
  if (has(q, 'luggage|baggage|bags|bellboy|porter|saman|सामान')) return forDesk('GENERAL', 'STAFF_REQUEST', 'Luggage help', 'help with luggage', 'सामान में मदद');
  if (has(q, 'taxi|cab|uber|ola|airport|pickup|pick up|railway station|bus stand|टैक्सी')) return forDesk('TRANSPORT', 'CAB_BOOKING_PREPARED', 'Taxi request', 'a taxi', 'टैक्सी');
  if (has(q, 'late checkout|late check-out|late check out|extend|extend stay')) {
    const r = forDesk('CHECKOUT', 'LATE_CHECKOUT_ELIGIBLE', 'Late checkout / extension request', 'late checkout or a longer stay', 'लेट चेकआउट');
    return knowledge.lateCheckoutPolicy ? { ...r, reply: `${r.reply} ${say('Hotel policy', 'होटल नीति')}: ${knowledge.lateCheckoutPolicy}` } : r;
  }

  // 5. Questions about the hotel
  if (has(q, 'checkout|check-out|check out|चेकआउट')) return fact('CHECKOUT', 'Checkout', knowledge.checkoutTime, [say('Late checkout', 'लेट चेकआउट')]);
  if (has(q, 'bill|folio|invoice|total amount|बिल')) return { reply: say('You can see your current bill on the Bill page of this screen. Ask the front desk if anything looks wrong.', 'आपका बिल इसी स्क्रीन के Bill पेज पर दिखता है। कुछ गलत लगे तो फ्रंट डेस्क से पूछें।') + desk, intent: 'CHECKOUT', quickReplies: [say('Contact front desk', 'फ्रंट डेस्क')], sentiment: 'NEUTRAL' };
  if (wifi || has(q, 'password|network')) return fact('FAQ', 'Wi-Fi', knowledge.wifiName ? `${knowledge.wifiName}${knowledge.wifiPassword ? ` · Password: ${knowledge.wifiPassword}` : ''}` : '', [say('Wi-Fi not working', 'वाईफाई खराब है')]);
  if (has(q, 'spa|massage|sauna|steam|jacuzzi|मसाज')) {
    if (has(q, 'book|slot|appointment|reserve')) return forDesk('SPA', 'SPA_RECOMMENDED', 'Spa booking request', 'a spa booking', 'स्पा बुकिंग');
    return fact('SPA', 'Spa', knowledge.spaHours, [say('Book a spa slot', 'स्पा बुकिंग')]);
  }
  if (has(q, 'pool|swimming|swim|पूल')) return fact('FAQ', 'Pool', knowledge.poolHours, []);
  if (has(q, 'gym|fitness|workout|treadmill|जिम')) return fact('FAQ', 'Gym', knowledge.gymHours, []);
  if (has(q, 'breakfast|nashta|नाश्ता') && !has(q, 'order|send|bhejo|room service')) return fact('FAQ', 'Breakfast', knowledge.breakfastTime, [say('Order food', 'खाना ऑर्डर')]);
  if (has(q, 'food|eat|dinner|lunch|breakfast|nashta|room service|menu|khana|chai|coffee|tea|snack|snacks|drinks|beverage|hungry|bhookh|order|biryani|pizza|burger|pasta|roti|dal|dessert|खाना|चाय|मेनू|नाश्ता')) {
    return {
      reply: say(`You can see the menu and order for ${room} with the button below.${knowledge.roomServiceHours ? ` Room service: ${knowledge.roomServiceHours}.` : ''}`, `नीचे के बटन से मेनू देखें और ${room} के लिए ऑर्डर करें।`),
      intent: 'ROOM_SERVICE', action: { type: 'ROOM_SERVICE_MENU', title: say('In-room dining menu', 'मेनू'), description: say(`Order to ${room}`, `${room} के लिए ऑर्डर`) },
      quickReplies: [say('View menu', 'मेनू देखें')], sentiment: 'POSITIVE',
    };
  }
  if (has(q, 'nearby|near by|sightseeing|places to visit|tourist|market|mall|shopping|temple|restaurants|ghumne')) return forDesk('RECOMMENDATIONS', 'STAFF_REQUEST', 'Asks for local suggestions', 'local suggestions', 'आसपास की जगहों की जानकारी');

  // 6. Only a greeting. Checked last, so "Hi, I need towels" is a request and not a greeting.
  if (has(q, 'hi|hello|hey|namaste|good morning|good afternoon|good evening|hola|salaam|नमस्ते') && q.trim().split(/\s+/).length <= 4) {
    return {
      reply: say(`Hello ${guestName}! Welcome${knowledge.hotelName ? ` to ${knowledge.hotelName}` : ''}. How can I help you in ${room}?`, `नमस्ते ${guestName}! ${knowledge.hotelName ? `${knowledge.hotelName} में ` : ''}आपका स्वागत है। ${room} के लिए क्या मदद करूँ?`),
      intent: 'GREETING', quickReplies: hi ? ['तौलिया चाहिए', 'पानी चाहिए', 'खाना ऑर्डर', 'वाईफाई'] : ['Need towels', 'Drinking water', 'Order food', 'Wi-Fi password'], sentiment: 'POSITIVE',
    };
  }

  // 7. Anything else goes to a person
  return {
    reply: hi || has(q, HINDI)
      ? `आपका संदेश फ्रंट डेस्क को भेज दिया है। वे यहीं जवाब देंगे।${desk}`
      : `I have passed your message to the front desk, and they will reply here.${desk}`,
    intent: hi ? 'GENERAL_HINDI' : 'GENERAL', action: staffAction('STAFF_REQUEST', 'Guest needs a reply'),
    quickReplies: hi ? ['मेनू देखें', 'सफाई चाहिए'] : ['View menu', 'Room cleaning', 'Wi-Fi password'], sentiment: 'URGENT',
  };
}
