/**
 * Arabic (Modern Standard Arabic) for the game.
 *
 * `translateArabic(english)` returns the Arabic for one string, or null when
 * there is none. Three layers, tried in order:
 *   1. WORDS: exact strings from the interface (case does not matter)
 *   2. SENTENCES: patterns for what the game server writes, with players' names
 *      and numbers filled in
 *   3. parts joined by " — " (a card's name and its rule), translated piece by piece
 * Card names and rules come straight from shared/ar.ts, the same wording that is
 * printed on the Arabic cards.
 */
import { ACTION_LABEL, CHAOS_DEFS, RULE_DEFS } from '../../shared/catalogue';
import { AR_ACTIONS, AR_CHAOS, AR_COLORS, AR_RULES } from '../../shared/ar';

/* ---------------------------------------------------------------- numbers */
const cards = (n: number) =>
  n === 1 ? 'بطاقة واحدة' : n === 2 ? 'بطاقتين' : n >= 3 && n <= 10 ? `${n} بطاقات` : `${n} بطاقة`;
const randomCards = (n: number) =>
  n === 1
    ? 'بطاقة عشوائية واحدة'
    : n === 2
      ? 'بطاقتين عشوائيتين'
      : n >= 3 && n <= 10
        ? `${n} بطاقات عشوائية`
        : `${n} بطاقة عشوائية`;

/* ------------------------------------------------------------------ words */
const WORDS: Record<string, string> = {
  // menu and settings
  play: 'العب',
  'how to play': 'طريقة اللعب',
  settings: 'الإعدادات',
  language: 'اللغة',
  'choose the language of the game': 'اختر لغة اللعبة',
  'sound effects': 'المؤثرات الصوتية',
  'cards, curses and chaos impacts': 'أصوات البطاقات واللعنات والفوضى',
  music: 'الموسيقى',
  'menu and lobby theme': 'موسيقى القائمة وغرفة الانتظار',
  animations: 'الحركات',
  'card flights, flips and shatter effects': 'حركة البطاقات وقلبها وتأثيرات التحطّم',
  'reduced motion': 'تقليل الحركة',
  'calms the logo and all transitions': 'يهدّئ الشعار وكل الانتقالات',
  'master volume': 'مستوى الصوت العام',
  'effects volume': 'مستوى المؤثرات',
  'music volume': 'مستوى الموسيقى',
  tooltips: 'التلميحات',
  'hover hints on cards and rules': 'تلميحات عند تمرير المؤشر على البطاقات والقواعد',
  'interface scale': 'حجم الواجهة',
  'sizing of cards on the table': 'حجم البطاقات على الطاولة',
  compact: 'صغير',
  normal: 'عادي',
  large: 'كبير',
  back: 'رجوع',
  'test sound': 'تجربة الصوت',
  'settings are saved on this device.': 'تُحفظ الإعدادات على هذا الجهاز.',
  // play and identity
  'create room': 'إنشاء غرفة',
  'join room': 'الانضمام إلى غرفة',
  'become the host, get a 5-letter code and invite up to 3 friends.':
    'كن المضيف، واحصل على رمز من 5 أحرف وادعُ حتى 3 أصدقاء.',
  'enter a room code and jump straight into the mayhem.': 'أدخل رمز الغرفة وانضم مباشرة إلى الفوضى.',
  'your identity': 'هويتك',
  'upload picture': 'رفع صورة',
  'upload a picture': 'رفع صورة',
  'no picture yet': 'لا توجد صورة بعد',
  'anonymous rulebreaker': 'كاسر قواعد مجهول',
  'pick a photo from your device — png, jpg, webp or gif, up to 6 mb.':
    'اختر صورة من جهازك — PNG أو JPG أو WEBP أو GIF، حتى 6 ميغابايت.',
  nickname: 'الاسم المستعار',
  'connecting…': 'جارٍ الاتصال…',
  'room code': 'رمز الغرفة',
  'e.g. gloopster': 'مثال: شهاب',
  'please choose a png, jpg, webp or gif image.': 'اختر صورة بصيغة PNG أو JPG أو WEBP أو GIF.',
  'that picture is too big — 6 mb maximum.': 'الصورة كبيرة جداً — الحد الأقصى 6 ميغابايت.',
  'that file could not be read.': 'تعذّرت قراءة الملف.',
  'that picture could not be read.': 'تعذّرت قراءة الصورة.',
  'your browser could not process that picture.': 'تعذّرت معالجة الصورة في متصفحك.',
  // lobby
  'waiting lobby': 'غرفة الانتظار',
  players: 'لاعبين',
  copy: 'نسخ',
  copied: 'تم النسخ',
  of: 'من',
  ready: 'جاهز',
  unready: 'إلغاء الجاهزية',
  '(you)': '(أنت)',
  host: 'المضيف',
  bot: 'روبوت',
  off: 'غير متصل',
  offline: 'غير متصل',
  empty: 'فارغ',
  'starting hand': 'بطاقات البداية',
  'rule pool': 'مجموعة القواعد',
  classic: 'كلاسيكية',
  extended: 'موسّعة',
  'the 8 printed curses and 7 rewards': 'اللعنات الثماني والمكافآت السبع المطبوعة',
  'adds action tax, reverse tax, compound tax, mirror curse, the leech and wanted':
    'تضيف ضريبة الحركة وضريبة العكس والضريبة المركّبة ولعنة المرآة والعلقة ومطلوب',
  'invite at least one more player (or add a bot) before the host can start.':
    'ادعُ لاعباً آخر على الأقل (أو أضف روبوتاً) قبل أن يبدأ المضيف.',
  '+ add bot': '+ أضف روبوتاً',
  'remove bot': 'إزالة الروبوت',
  'start match': 'ابدأ المباراة',
  leave: 'مغادرة',
  // table
  history: 'السجل',
  'game history': 'سجل اللعبة',
  hide: 'إخفاء',
  draw: 'سحب',
  discard: 'المهملات',
  effects: 'التأثيرات',
  cw: 'مع الساعة',
  ccw: 'عكس الساعة',
  'your turn': 'دورك',
  cards: 'بطاقات',
  'in your hand': 'في يدك',
  'no cards left.': 'لا توجد بطاقات.',
  'draw pile': 'كومة السحب',
  'playing direction': 'اتجاه اللعب',
  'no active effects': 'لا توجد تأثيرات فعّالة',
  'shuffling…': 'جارٍ الخلط…',
  'online (p2p)': 'أونلاين (P2P)',
  'this device': 'هذا الجهاز',
  'game server': 'خادم اللعبة',
  'multiplayer transport': 'وسيلة اللعب الجماعي',
  'multiplayer mode': 'نمط اللعب الجماعي',
  'online through your dedicated server.': 'أونلاين عبر الخادم المخصص.',
  'peer-to-peer between devices — the host’s browser runs the match.': 'نظير إلى نظير بين الأجهزة — متصفح المضيف يدير المباراة.',
  'same browser only — rooms live in tabs of this site.': 'المتصفح نفسه فقط — الغرف تعيش في تبويبات هذا الموقع.',
  'checking…': 'جارٍ الفحص…',
  'connection check': 'فحص الاتصال',
  'final places': 'الترتيب النهائي',
  'waiting for host': 'بانتظار المضيف',
  'pick a nickname with at least 2 characters.': 'اختر اسماً من حرفين على الأقل.',
  'enter the 5-letter room code.': 'أدخل رمز الغرفة المكوّن من 5 أحرف.',
  'skip!': 'تخطّي!',
  'reverse!': 'عكس!',
  'draw 2!': 'اسحب 2!',
  'stacked!': 'تراكم!',
  'ouch!': 'آه!',
  'swap!': 'تبديل!',
  'yoink!': 'خطفتها!',
  'reward!': 'مكافأة!',
  'cursed!': 'لعنة!',
  'blocked!': 'تم الصدّ!',
  'broken!': 'انكسر!',
  'darkness!': 'الظلام!',
  'black cards are in play': 'البطاقات السوداء في اللعب',
  'chaos!': 'فوضى!',
  'your turn!': 'دورك!',
  'dealing…': 'جارٍ التوزيع…',
  reward: 'مكافأة',
  curse: 'لعنة',
  chaos: 'فوضى',
  red: 'أحمر',
  blue: 'أزرق',
  green: 'أخضر',
  yellow: 'أصفر',
  black: 'أسود',
  'draw two incoming': 'اسحب 2 قادمة',
  'choose a target': 'اختر هدفاً',
  'oracle — peek at:': 'العرّاف — اطّلع على يد:',
  'empty hand.': 'اليد فارغة.',
  'no valid targets.': 'لا توجد أهداف صالحة.',
  'effect broken': 'انكسر التأثير',
  'steal one': 'اسرق واحدة',
  'put it back': 'أعدها',
  'play it': 'العبها',
  rematch: 'إعادة المباراة',
  'main menu': 'القائمة الرئيسية',
  'match over': 'انتهت المباراة',
  'you win!': 'فزت!',
  'you lose': 'خسرت',
  '3 players': '3 لاعبين',
  '(you).': '(أنت).',
  'stack it': 'ضاعِفها',
  'draw cards': 'اسحب البطاقات',
  confirm: 'تأكيد',
  cancel: 'إلغاء',
  close: 'إغلاق',
  'play now': 'العب الآن',
  'back to menu': 'العودة إلى القائمة',
  // toasts and errors
  'cannot play': 'لا يمكن اللعب',
  'cannot end turn': 'لا يمكن إنهاء الدور',
  'not yet': 'ليس بعد',
  'not playable': 'غير قابلة للعب',
  'wait for your turn.': 'انتظر دورك.',
  unavailable: 'غير متاح',
  rematch_: 'إعادة المباراة',
  'not your turn': 'ليس دورك',
  'card not in hand': 'البطاقة ليست في يدك',
  'invalid choice': 'اختيار غير صالح',
  'invalid target': 'هدف غير صالح',
  'not your decision': 'ليس هذا قرارك',
  'nothing to choose': 'لا شيء للاختيار',
  'nothing to respond to': 'لا شيء للرد عليه',
  'only a draw two can stack': 'يمكن مضاعفة «اسحب 2» فقط',
  'only the host can start': 'المضيف وحده يستطيع البدء',
  'only the host can add bots': 'المضيف وحده يستطيع إضافة الروبوتات',
  'only the host can start a rematch': 'المضيف وحده يستطيع بدء إعادة المباراة',
  'everyone must be ready': 'يجب أن يكون الجميع جاهزين',
  'match already started': 'بدأت المباراة بالفعل',
  'the match already started': 'بدأت المباراة بالفعل',
  'the match is still running': 'المباراة ما زالت جارية',
  'match has ended': 'انتهت المباراة',
  'resolve the current prompt first': 'أنهِ الطلب الحالي أولاً',
  'select a card from your hand': 'اختر بطاقة من يدك',
  'that hand is empty': 'هذه اليد فارغة',
  'you already drew this turn': 'سحبت بالفعل في هذا الدور',
  'you must draw before passing': 'يجب أن تسحب قبل التمرير',
  'oracle unavailable': 'العرّاف غير متاح',
  'reward vanished': 'اختفت المكافأة',
  'curse vanished': 'اختفت اللعنة',
  'choose a curse to send back to its creator': 'اختر لعنة لإعادتها إلى صاحبها',
  'choose a reward to steal': 'اختر مكافأة لسرقتها',
  'choose an opponent to receive 1–5 random cards': 'اختر خصماً ليتلقى من 1 إلى 5 بطاقات عشوائية',
  'discard up to 3 cards (they will not activate)': 'تخلّص من حتى 3 بطاقات (لن تُفعَّل)',
  'room not found': 'الغرفة غير موجودة',
  'could not create room': 'تعذّر إنشاء الغرفة',
  'could not join that room': 'تعذّر الانضمام إلى تلك الغرفة',
  'could not start': 'تعذّر البدء',
  'could not start a rematch': 'تعذّر بدء إعادة المباراة',
  'set your name and avatar first': 'حدّد اسمك وصورتك أولاً',
  // server titles
  'match started!': 'بدأت المباراة!',
  stalemate: 'جمود',
  'tax due': 'ضريبة مستحقة',
  'card drawn': 'سُحبت بطاقة',
  'draw pile empty': 'كومة السحب فارغة',
  'mandatory draw': 'سحب إلزامي',
  pass: 'تمرير',
  penalty: 'عقوبة',
  'draw two stacked': 'اسحب 2 مضاعفة',
  'victory blocked': 'الفوز محظور',
  'match started': 'بدأت المباراة',
  'wanted · bounty paid': 'مطلوب · دُفعت الجائزة',
  'breakdown punishment': 'عقوبة الانهيار',
  'rule activated': 'فُعّلت قاعدة',
  'rule destroyed': 'دُمّرت قاعدة',
  'action activated': 'فُعّلت بطاقة حركة',
  'shadow pack removed': 'أُزيلت حزمة الظل',
  "goblin's touch": 'لمسة العفريت',
  "goblin's touch ended": 'انتهت لمسة العفريت',
  'no valid target': 'لا هدف صالح',
  'no exchange': 'لا تبادل',
  'no reward': 'لا مكافأة',
  'no curse': 'لا لعنة',
  skip: 'تخطّي',
  reverse: 'عكس',
  'draw two': 'اسحب 2',
  'swap hands': 'تبديل الأيدي',
  // how to play
  'empty your hand first. break the rules on your way there, and make sure everyone else suffers.':
    'أفرغ يدك أولاً. اكسر القواعد في طريقك، واجعل الجميع يعاني.',
  'match the top card': 'طابِق البطاقة العليا',
  'play curses on your rivals': 'العب اللعنات على منافسيك',
  'be first to empty your hand': 'كن أول من يُفرغ يده',
  chapters: 'الفصول',
  'the basics': 'الأساسيات',
  matching: 'المطابقة',
  drawing: 'السحب',
  'action cards': 'بطاقات الحركة',
  curses: 'اللعنات',
  rewards: 'المكافآت',
  breakdown: 'الانهيار',
  'dark curse': 'اللعنة السوداء',
  winning: 'الفوز',
  '2 to 4 players. everyone starts with 7 cards and one card is turned face up in the middle.':
    'من 2 إلى 4 لاعبين. يبدأ كل لاعب بـ7 بطاقات وتُقلب بطاقة واحدة في الوسط.',
  numbers: 'أرقام',
  actions: 'حركة',
  rules: 'قواعد',
  'the first player to empty their hand takes first place, but the match keeps going until only one player is left.':
    'أول من يُفرغ يده ينال المركز الأول، لكن المباراة تستمر حتى يبقى لاعب واحد.',
  'play a card that matches the top card by colour, by number, or, for action cards, by symbol.':
    'العب بطاقة تطابق البطاقة العليا باللون أو بالرقم، أو بالرمز في بطاقات الحركة.',
  'top card': 'البطاقة العليا',
  'same number': 'الرقم نفسه',
  'same colour': 'اللون نفسه',
  'rule and chaos cards never need to match. they go to the effect zone instead of the main pile.':
    'بطاقات القواعد والفوضى لا تحتاج إلى مطابقة. تذهب إلى منطقة التأثيرات بدل الكومة الرئيسية.',
  'you can draw when you have nothing to play, or any time you like.':
    'يمكنك السحب حين لا تملك ما تلعبه، أو في أي وقت تشاء.',
  'drawing is optional while you still hold a playable card.': 'السحب اختياري ما دامت في يدك بطاقة صالحة للعب.',
  'draw one on purpose and you may play it if it fits; if not, your turn ends.':
    'إن سحبت بطاقة عمداً فيمكنك لعبها إن كانت مناسبة، وإلا ينتهي دورك.',
  'with nothing playable you keep drawing until you find a card that fits.':
    'إن لم تملك ما تلعبه فتسحب حتى تجد بطاقة مناسبة.',
  'nothing is drawn for you at the start of a turn.': 'لا يُسحب لك شيء في بداية الدور.',
  'the draw pile is never reshuffled. when it runs out, you pass.':
    'لا تُعاد كومة السحب إلى الخلط. حين تنفد، تمرّر دورك.',
  'coloured cards with a symbol instead of a number.': 'بطاقات ملوّنة عليها رمز بدل الرقم.',
  'the next player loses their turn.': 'يخسر اللاعب التالي دوره.',
  'flips the direction of play.': 'يعكس اتجاه اللعب.',
  'the next player draws 2, or stacks another draw two. penalties add up.':
    'يسحب اللاعب التالي بطاقتين، أو يضيف «اسحب 2» أخرى. تتراكم العقوبات.',
  'trade hands with an opponent you choose.': 'بدّل يدك مع خصم تختاره.',
  'take a random card from an opponent you choose.': 'خذ بطاقة عشوائية من خصم تختاره.',
  'play swap hands or steal one as your very last card and you never have to finish it. you keep the win.':
    'إن لعبت «تبديل الأيدي» أو «اسرق واحدة» كآخر بطاقة لك فلا حاجة لإتمامها، ويبقى فوزك.',
  'rule cards go to the effect zone, separate from the main pile, and stay active until they are destroyed or resolved. curses hurt the player you aim them at.':
    'تذهب بطاقات القواعد إلى منطقة التأثيرات بعيداً عن الكومة الرئيسية، وتبقى فعّالة حتى تُدمَّر أو تنتهي. اللعنات تؤذي اللاعب الذي توجّهها إليه.',
  'when rules clash, a rule on one player beats a rule on everyone, and a newer rule beats an older one. remove the newest and the one before it comes back.':
    'عند تعارض القواعد، تغلب القاعدة الموجّهة إلى لاعب واحد القاعدة الموجّهة إلى الجميع، وتغلب القاعدة الأحدث الأقدم. إن أزلت الأحدث تعود التي قبلها.',
  'rewards help whoever plays them.': 'المكافآت تساعد من يلعبها.',
  'one-shot cards that change the whole table.': 'بطاقات لمرة واحدة تغيّر الطاولة كلها.',
  'dark curse adds black as a fifth colour and shuffles the shadow pack into the draw pile: black 0 to 9 and the five actions.':
    'تضيف اللعنة السوداء الأسود لوناً خامساً وتخلط حزمة الظل في كومة السحب: أسود من 0 إلى 9 وبطاقات الحركة الخمس.',
  'black cards match other black cards, and match numbers or symbols across colours as usual.':
    'البطاقات السوداء تطابق السوداء الأخرى، وتطابق الأرقام والرموز عبر الألوان كالمعتاد.',
  'when dark curse ends, undrawn shadow cards leave the deck and black cards in hands turn into a random normal colour of the same number or symbol. a black top card goes back to the last legal normal colour.':
    'عند انتهاء اللعنة السوداء، تغادر بطاقات الظل غير المسحوبة الكومة، وتتحول البطاقات السوداء في الأيدي إلى لون عادي عشوائي بالرقم أو الرمز نفسه. وتعود البطاقة السوداء العليا إلى آخر لون عادي صالح.',
  'if an effect a player created cannot finish, such as a forced draw from an empty pile, it cracks and shatters.':
    'إن تعذّر على تأثير أنشأه لاعب أن يكتمل، كسحب إجباري من كومة فارغة، فإنه ينكسر ويتحطّم.',
  'whoever created it is punished with 1 to 10 random cards: half the time numbers, then 25% actions, 15% rules and 10% chaos. blocked or finished effects never break.':
    'يُعاقَب من أنشأه بـ1 إلى 10 بطاقات عشوائية: نصفها أرقام، ثم 25% حركة، و15% قواعد، و10% فوضى. التأثيرات المحظورة أو المنتهية لا تنكسر أبداً.',
  'everyone gets a place, not only the winner.': 'لكل لاعب مركز، لا الفائز وحده.',
  'first to empty their hand takes first place.': 'أول من يُفرغ يده ينال المركز الأول.',
  'play carries on, and each next finisher takes the next place.': 'يستمر اللعب، وكل لاعب ينهي بعده ينال المركز التالي.',
  'the match ends when one player is left. they take last place.': 'تنتهي المباراة حين يبقى لاعب واحد، وينال المركز الأخير.',
  'victory is checked after your last card has finished doing its job. there is no button to press.':
    'يُتحقَّق من الفوز بعد أن تُنهي بطاقتك الأخيرة تأثيرها. لا يوجد زر تضغطه.',
  // action card tooltips and server action texts
  'next player loses their turn.': 'يخسر اللاعب التالي دوره.',
  'playing direction reverses.': 'ينعكس اتجاه اللعب.',
  'next player draws 2, or stacks another draw two.': 'يسحب اللاعب التالي بطاقتين، أو يضيف «اسحب 2» أخرى.',
  'swap your entire hand with a chosen opponent.': 'بدّل يدك كاملة مع خصم تختاره.',
  'the next player loses their turn': 'يخسر اللاعب التالي دوره',
  'playing direction reversed': 'انعكس اتجاه اللعب',
  'the next player draws two or stacks': 'يسحب اللاعب التالي بطاقتين أو يضاعفها',
  'hands are exchanged': 'تُتبادل الأيدي',
  'a random card is taken': 'تُؤخذ بطاقة عشوائية',
  'affects everyone': 'تؤثر على الجميع',
  // server sentences without names
  'the draw pile is empty and no card can be played. remaining players are ranked by hand size.':
    'كومة السحب فارغة ولا يمكن لعب أي بطاقة. يُرتَّب اللاعبون المتبقون حسب عدد بطاقاتهم.',
  'their cards return to their printed colours.': 'تعود بطاقاتهم إلى ألوانها المطبوعة.',
  "every player's coloured cards are now green.": 'أصبحت بطاقات الجميع الملوّنة خضراء.',
  'black is now a colour. the shadow pack has entered the draw pile.':
    'الأسود لون الآن. دخلت حزمة الظل إلى كومة السحب.',
  'dark curse lifted. black cards fade back into the four colours.':
    'رُفعت اللعنة السوداء. تعود البطاقات السوداء إلى الألوان الأربعة.',
  'every active curse and reward shatters.': 'تتحطم كل لعنة ومكافأة فعّالة.',
  'anti-theft or an empty table stopped the exchange.': 'أوقف مضاد السرقة أو الطاولة الفارغة التبادل.',
  'every active player passed their hand to the next player.': 'مرّر كل لاعب فعّال يده إلى اللاعب التالي.',
  'every opponent received a random curse.': 'تلقى كل خصم لعنة عشوائية.',
  'there is no reward to steal.': 'لا توجد مكافأة لسرقتها.',
  'there is no curse to send back.': 'لا توجد لعنة لإعادتها.',
  'no cards left to draw — play a card or pass.': 'لا توجد بطاقات للسحب — العب بطاقة أو مرّر.',
  'draw pile is empty — turn passes.': 'كومة السحب فارغة — ينتقل الدور.',
  'stalemate — nobody can play and the draw pile is empty.': 'جمود — لا أحد يستطيع اللعب وكومة السحب فارغة.',
  'match over — final rankings recorded.': 'انتهت المباراة — سُجّلت الترتيبات النهائية.',
  'dark curse — shadow pack shuffled into the draw pile.': 'اللعنة السوداء — خُلطت حزمة الظل في كومة السحب.',
  'dark curse lifted — shadow pack removed.': 'رُفعت اللعنة السوداء — أُزيلت حزمة الظل.',
  "goblin's touch ended — printed colours restored.": 'انتهت لمسة العفريت — عادت الألوان المطبوعة.',
  'total exchange — hands rotated around the table.': 'التبادل الشامل — دارت الأيدي حول الطاولة.',
  'curse storm — random curses rained on every opponent.': 'عاصفة اللعنات — انهالت لعنات عشوائية على كل خصم.',
  'reality break — one more card may be played, ignoring matching.': 'كسر الواقع — يمكن لعب بطاقة إضافية دون مطابقة.',
};

// Card names and rules: the same words that are printed on the Arabic cards.
const NAMES: [string, string][] = [];
const add = (en: string, ar: string) => {
  WORDS[en.toLowerCase()] = ar;
};
for (const [id, def] of Object.entries(RULE_DEFS)) {
  const a = AR_RULES[id];
  if (!a) continue;
  add(def.name, a.name);
  add(def.text, a.text);
  NAMES.push([def.name, a.name]);
}
for (const [id, def] of Object.entries(CHAOS_DEFS)) {
  const a = AR_CHAOS[id];
  if (!a) continue;
  add(def.name, a.name);
  add(def.text, a.text);
  NAMES.push([def.name, a.name]);
}
for (const [k, label] of Object.entries(ACTION_LABEL)) {
  add(label, AR_ACTIONS[k].name);
  NAMES.push([label, AR_ACTIONS[k].name]);
}
NAMES.push(["Goblin's Touch", 'لمسة العفريت'], ['Goblin', 'العفريت'], ['Shield', 'الدرع']);
add('Goblin', 'العفريت');
NAMES.sort((a, b) => b[0].length - a[0].length);

const colorWord = (w: string) => AR_COLORS[w.toLowerCase()]?.replace(/^ال/, '') ?? w;

/** Card names inside a sentence, as the Arabic card names. */
function names(text: string): string {
  let out = text;
  for (const [en, ar] of NAMES) out = out.replace(new RegExp(`\\b${en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), ar);
  return out;
}

/* -------------------------------------------------------------- sentences */
type Rule = [RegExp, (m: RegExpMatchArray) => string];
const N = '(.+?)';
const SENTENCES: Rule[] = [
  [/^you came (\d+)(?:st|nd|rd|th)$/i, (m) => `جئت في المركز ${m[1]}`],
  [/^match started — (\d+) cards each\. first to empty their hand wins the round\.$/i, (m) => `بدأت المباراة — ${cards(+m[1])} لكل لاعب. أول من يُفرغ يده يفوز بالجولة.`],
  [new RegExp(`^${N} draws 1 card\\.$`, 'i'), (m) => `${m[1]} يسحب بطاقة.`],
  [new RegExp(`^${N} gains a coin \\((\\d+)/3\\)\\.$`, 'i'), (m) => `${m[1]} يكسب عملة (${m[2]}/3).`],
  [new RegExp(`^payment #(\\d+): ${N} must draw (\\d+) cards\\.$`, 'i'), (m) => `الدفعة #${m[1]}: على ${m[2]} أن يسحب ${cards(+m[3])}.`],
  [new RegExp(`^${N} placed #(\\d+) by hand size\\.$`, 'i'), (m) => `${m[1]} جاء في المركز #${m[2]} حسب عدد البطاقات.`],
  [new RegExp(`^${N} receives a random card\\.$`, 'i'), (m) => `${m[1]} يحصل على بطاقة عشوائية.`],
  [new RegExp(`^${N} receives a bounty card\\. the curse is spent\\.$`, 'i'), (m) => `${m[1]} يحصل على بطاقة الجائزة. انتهت اللعنة.`],
  [new RegExp(`^${N} reduces the draw to 0\\.$`, 'i'), (m) => `${m[1]} يخفض السحب إلى 0.`],
  [new RegExp(`^${N} draws (\\d+) cards?\\.$`, 'i'), (m) => `${m[1]} يسحب ${cards(+m[2])}.`],
  [new RegExp(`^${N} could not continue\\.$`, 'i'), (m) => `تعذّر على ${names(m[1])} المتابعة.`],
  [new RegExp(`^effect breakdown — ${N} could not continue\\.$`, 'i'), (m) => `انهيار التأثير — تعذّر على ${names(m[1])} المتابعة.`],
  [new RegExp(`^${N} receives (\\d+) random cards?\\.$`, 'i'), (m) => `${m[1]} يحصل على ${randomCards(+m[2])}.`],
  [new RegExp(`^${N} is reflected onto ${N}\\.$`, 'i'), (m) => `ارتدّت ${names(m[1])} على ${m[2]}.`],
  [new RegExp(`^${N}'s shield blocked ${N}\\.$`, 'i'), (m) => `درع ${m[1]} صدّ ${names(m[2])}.`],
  [new RegExp(`^a shield blocked ${N}\\.$`, 'i'), (m) => `درع صدّ ${names(m[1])}.`],
  [/^every coloured card (.+) holds is now green\.$/i, (m) => `أصبحت كل بطاقة ملوّنة في يد ${m[1]} خضراء.`],
  [new RegExp(`^goblin's touch — ${N}'s coloured cards are now green\\.$`, 'i'), (m) => `لمسة العفريت — أصبحت بطاقات ${m[1]} الملوّنة خضراء.`],
  [new RegExp(`^${N} loses their turn\\.$`, 'i'), (m) => `${m[1]} يخسر دوره.`],
  [/^playing direction is now (clockwise|counter-clockwise)\.$/i, (m) => `اتجاه اللعب الآن: ${/^clock/i.test(m[1]) ? 'مع عقارب الساعة' : 'عكس عقارب الساعة'}.`],
  [/^direction reversed \((clockwise|counter-clockwise)\)\.$/i, (m) => `انعكس الاتجاه (${/^clock/i.test(m[1]) ? 'مع عقارب الساعة' : 'عكس عقارب الساعة'}).`],
  [new RegExp(`^${N} must respond with a draw two or draw 2\\.$`, 'i'), (m) => `على ${m[1]} أن يرد بـ«اسحب 2» أو يسحب بطاقتين.`],
  [/^(swap hands|steal one) found no unprotected target\.$/i, (m) => `لم تجد «${names(m[1])}» هدفاً غير محميّ.`],
  [/^nobody left to (swap with|steal from) — the win stands\.$/i, (m) => `لا أحد متبقٍّ ${/swap/i.test(m[1]) ? 'للتبديل معه' : 'للسرقة منه'} — يبقى الفوز.`],
  [new RegExp(`^${N} went out — the rest of the table swapped hands\\.$`, 'i'), (m) => `${m[1]} أنهى بطاقاته — بدّل بقية اللاعبين أيديهم.`],
  [new RegExp(`^${N} went out — ${N} took a card from ${N}\\.$`, 'i'), (m) => `${m[1]} أنهى بطاقاته — أخذ ${m[2]} بطاقة من ${m[3]}.`],
  [new RegExp(`^${N} finished with swap hands; the remaining players swapped\\.$`, 'i'), (m) => `${m[1]} أنهى بـ«تبديل الأيدي»؛ بدّل بقية اللاعبين أيديهم.`],
  [new RegExp(`^${N} finished with steal one; ${N} took a card from ${N}\\.$`, 'i'), (m) => `${m[1]} أنهى بـ«اسرق واحدة»؛ أخذ ${m[2]} بطاقة من ${m[3]}.`],
  [new RegExp(`^${N} is protected\\.$`, 'i'), (m) => `${m[1]} محميّ.`],
  [new RegExp(`^${N} picked a card out of ${N}'s hand\\.$`, 'i'), (m) => `${m[1]} اختار بطاقة من يد ${m[2]}.`],
  [new RegExp(`^${N} stole the card ${N} chose from ${N}\\.$`, 'i'), (m) => `${m[1]} سرق البطاقة التي اختارها من ${m[3]}.`],
  [new RegExp(`^${N} swapped hands with ${N}\\.$`, 'i'), (m) => `${m[1]} بدّل يده مع ${m[2]}.`],
  [new RegExp(`^${N} stole (?:a|one) random card from ${N}\\.$`, 'i'), (m) => `${m[1]} سرق بطاقة عشوائية من ${m[2]}.`],
  [/^(\d+) opponents draw 2 cards\.$/i, (m) => `يسحب ${m[1]} من الخصوم بطاقتين.`],
  [new RegExp(`^${N} removed all curses affecting them\\.$`, 'i'), (m) => `${m[1]} أزال كل اللعنات المؤثرة عليه.`],
  [/^clean slate — (\d+) curse\(s\) removed\.$/i, (m) => `صفحة بيضاء — أُزيلت ${m[1]} لعنة.`],
  [/^(\d+) card\(s\) discarded without effect\.$/i, (m) => `تم التخلص من ${m[1]} بطاقة دون تفعيل.`],
  [new RegExp(`^${N} trimmed (\\d+) card\\(s\\)\\.$`, 'i'), (m) => `${m[1]} تخلّص من ${m[2]} بطاقة.`],
  [new RegExp(`^${N} stole (?:the reward )?(.+)\\.$`, 'i'), (m) => `${m[1]} سرق ${names(m[2])}.`],
  [new RegExp(`^${N} may play one more card, ignoring colou?r and number\\.$`, 'i'), (m) => `يمكن لـ${m[1]} لعب بطاقة إضافية دون التقيّد باللون أو الرقم.`],
  [new RegExp(`^${N} is sent back to ${N}\\.$`, 'i'), (m) => `أُعيدت ${names(m[1])} إلى ${m[2]}.`],
  [new RegExp(`^${N} reflected ${N} back to its creator\\.$`, 'i'), (m) => `${m[1]} أرجع ${names(m[2])} إلى صاحبها.`],
  [/^random fate — (\d+) cards to (.+)\.$/i, (m) => `القدر العشوائي — ${cards(+m[1])} إلى ${m[2]}.`],
  [new RegExp(`^${N} cannot finish while a restricting rule is active and receives a card\\.$`, 'i'), (m) => `لا يستطيع ${m[1]} إنهاء بطاقاته بينما قاعدة مقيِّدة فعّالة، ويحصل على بطاقة.`],
  [new RegExp(`^${N}'s victory is blocked by a rule — they receive a card\\.$`, 'i'), (m) => `فوز ${m[1]} محظور بسبب قاعدة — يحصل على بطاقة.`],
  [new RegExp(`^${N} finished in place #?(\\d+)!?\\.?$`, 'i'), (m) => `${m[1]} أنهى المباراة في المركز ${m[2]}!`],
  [new RegExp(`^${N} is the last rulebreaker standing\\.$`, 'i'), (m) => `${m[1]} هو آخر كاسر قواعد صامد.`],
  [new RegExp(`^${N} drew a card and could not play it\\.$`, 'i'), (m) => `${m[1]} سحب بطاقة ولم يستطع لعبها.`],
  [new RegExp(`^${N} used (lucky exit|oracle)\\.$`, 'i'), (m) => `${m[1]} استخدم ${names(m[2])}.`],
  [new RegExp(`^${N} drew (\\d+) cards?(?: looking for a playable one)?\\.$`, 'i'), (m) => `${m[1]} سحب ${cards(+m[2])} بحثاً عن بطاقة صالحة.`],
  [new RegExp(`^${N} passed — draw pile empty\\.$`, 'i'), (m) => `${m[1]} مرّر — كومة السحب فارغة.`],
  [new RegExp(`^${N} cannot play and the draw pile is empty\\. turn passes\\.$`, 'i'), (m) => `${m[1]} لا يستطيع اللعب وكومة السحب فارغة. ينتقل الدور.`],
  [new RegExp(`^${N} ended their turn\\.$`, 'i'), (m) => `${m[1]} أنهى دوره.`],
  [new RegExp(`^${N} stacked a draw two \\(penalty (\\d+)\\)\\.$`, 'i'), (m) => `${m[1]} أضاف «اسحب 2» أخرى (العقوبة ${m[2]}).`],
  [new RegExp(`^${N} took the draw two penalty \\((\\d+) cards\\) and lost the turn\\.$`, 'i'), (m) => `${m[1]} تلقّى عقوبة «اسحب 2» (${cards(+m[2])}) وخسر دوره.`],
  [new RegExp(`^${N} played ${N}(?: \\((red|blue|green|yellow|black)\\))?\\.$`, 'i'), (m) => `${m[1]} لعب ${names(m[2])}${m[3] ? ` (${colorWord(m[3])})` : ''}.`],
  [new RegExp(`^${N} activated by ${N}\\.$`, 'i'), (m) => `${names(m[1])} فعّلها ${m[2]}.`],
  [new RegExp(`^${N} removed \\((.+)\\)\\.$`, 'i'), (m) => `أُزيلت ${names(m[1])} (${reason(m[2])}).`],
  [new RegExp(`^pick a card from ${N}'?s? hand$`, 'i'), (m) => `اختر بطاقة من يد ${m[1]}`],
  [/^select up to (\d+) cards to discard \(no effects\)\.$/i, (m) => `اختر حتى ${m[1]} بطاقات للتخلص منها (بلا تفعيل).`],
  [/^you must draw (\d+) cards? — or stack another draw two\.$/i, (m) => `عليك أن تسحب ${cards(+m[1])} — أو تضيف «اسحب 2» أخرى.`],
  [/^(.+) — pick it up$/i, (m) => `${names(m[1])} — التقطها`],
  [/^show (.+)$/i, (m) => `عرض ${names(m[1])}`],
  [/^place #(\d+)$/i, (m) => `المركز #${m[1]}`],
  [/^colou?r chosen: (.+)$/i, (m) => `اللون المختار: ${colorWord(m[1])}`],
  [/^transformed into green by goblin's touch$/i, () => 'تحوّلت إلى الأخضر بلمسة العفريت'],
  [/^room is full \((\d+) players\)$/i, (m) => `الغرفة ممتلئة (${m[1]} لاعبين)`],
  [/^need at least (\d+) players$/i, (m) => `يلزم ${m[1]} لاعبين على الأقل`],
  [/^(\d+) players?$/i, (m) => `${m[1]} لاعبين`],
];

function reason(r: string): string {
  const map: Record<string, string> = {
    'bounty paid': 'دُفعت الجائزة',
    'effect breakdown': 'انهيار التأثير',
    'blocked an effect': 'صدّت تأثيراً',
    'blocked by shield': 'صدّها الدرع',
    used: 'استُخدمت',
    removed: 'أُزيلت',
  };
  return map[r.toLowerCase()] ?? names(r);
}

/* ------------------------------------------------------------------- main */
const cache = new Map<string, string | null>();

function once(text: string): string | null {
  const key = text.replace(/\s+/g, ' ').trim();
  const hit = WORDS[key.toLowerCase()];
  if (hit) return hit;
  for (const [re, fn] of SENTENCES) {
    const m = key.match(re);
    if (m) return fn(m);
  }
  // A card's uppercase title ("COLOR PRISON") is the card's name.
  const pre = names(key);
  if (pre !== key && !/[A-Za-z]{3}/.test(pre)) return pre;
  return null;
}

export function translateArabic(text: string): string | null {
  if (cache.has(text)) return cache.get(text)!;
  let out = once(text);
  if (out === null && text.includes(' — ')) {
    const parts = text.split(' — ');
    const done = parts.map((p) => once(p));
    if (done.some((d) => d !== null)) out = parts.map((p, i) => done[i] ?? p).join(' — ');
  }
  if (cache.size > 2000) cache.clear();
  cache.set(text, out);
  return out;
}
