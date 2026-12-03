/**
 * Arabic names and rules for the cards.
 *
 * The English wording lives in `catalogue.ts`; this is the same set of cards in
 * Modern Standard Arabic. Both the card-art build (`scripts/build-card-art.mjs`)
 * and the game UI read from here, so a card's face and its tooltip always agree.
 * Numerals stay Western (1, 2, 3) like the numbers printed on the cards.
 */
export interface ArCard {
  name: string;
  text: string;
}

export const AR_ACTIONS: Record<string, ArCard> = {
  skip: { name: 'تخطّي', text: 'يخسر اللاعب التالي دوره.' },
  reverse: { name: 'عكس', text: 'ينعكس اتجاه اللعب.' },
  draw2: { name: 'اسحب 2', text: 'يسحب اللاعب التالي بطاقتين، أو يرد بـ«اسحب 2» أخرى.' },
  swap: { name: 'تبديل الأيدي', text: 'بدّل يدك كاملة مع خصم تختاره.' },
  steal: { name: 'اسرق واحدة', text: 'خذ بطاقة عشوائية من خصم تختاره.' },
};

export const AR_RULES: Record<string, ArCard> = {
  'color-prison': { name: 'سجن اللون', text: 'اختر لوناً. لا يستطيع الهدف لعب بطاقات هذا اللون.' },
  'action-lock': { name: 'قفل الحركة', text: 'لا يستطيع الهدف لعب بطاقات الحركة.' },
  'heavy-toll': { name: 'الجباية الثقيلة', text: 'يسحب الهدف بطاقة واحدة في بداية كل دور.' },
  'open-book': { name: 'الكتاب المفتوح', text: 'اكشف يد الهدف كاملة أمام الجميع.' },
  'number-lock': { name: 'قفل الأرقام', text: 'لا يستطيع الهدف لعب الأرقام 7 أو 8 أو 9.' },
  'color-freeze': { name: 'تجميد اللون', text: 'اختر لوناً. لا أحد يستطيع لعب هذا اللون.' },
  'action-tax': { name: 'ضريبة الحركة', text: 'يسحب الجميع عداك بطاقة بعد لعب بطاقة حركة.' },
  'reverse-tax': { name: 'ضريبة العكس', text: 'يسحب الهدف بطاقة كلما لعب بطاقة «عكس».' },
  'dark-curse': { name: 'اللعنة السوداء', text: 'افتح اللون الخامس: الأسود. تدخل بطاقات الظل إلى اللعبة.' },
  'compound-tax': { name: 'الضريبة المركّبة', text: 'عملة دَين كل دور. كل 3 عملات تفرض دفعة بطاقات متزايدة.' },
  'mirror-curse': { name: 'لعنة المرآة', text: 'تُرتدّ التأثيرات السلبية إلى صاحبها. لا تتسلسل الانعكاسات.' },
  'the-leech': { name: 'العلقة', text: 'كلما سحب الهدف بطاقة، تحصل أنت على بطاقة عشوائية.' },
  wanted: { name: 'مطلوب', text: 'أول خصم يجعل الهدف يسحب يحصل على بطاقة عشوائية.' },
  'goblins-touch': { name: 'العفريت', text: 'تتحول بطاقات الجميع الملونة إلى الأخضر حتى تنتهي اللعنة.' },
  shield: { name: 'الدرع', text: 'يصدّ أول تأثير سلبي قادم من قاعدة أو فوضى يستهدفك.' },
  'double-play': { name: 'اللعب المزدوج', text: 'العب بطاقتين صالحتين من الكومة الرئيسية في دورك.' },
  'color-freedom': { name: 'حرية اللون', text: 'تجاهل قيود الألوان الناتجة عن اللعنات.' },
  'draw-guard': { name: 'حارس السحب', text: 'تُخفَّض عقوبات السحب القادمة بمقدار بطاقة، حتى الصفر.' },
  oracle: { name: 'العرّاف', text: 'اكشف يد أحد الخصوم كاملة لك وحدك.' },
  'anti-theft': { name: 'مضاد السرقة', text: 'تحمي يدك من «اسرق واحدة» و«تبديل الأيدي».' },
  'lucky-exit': { name: 'مخرج الحظ', text: 'عند العجز، اسحب بطاقة وأنهِ دورك بدل السحب المتواصل.' },
};

export const AR_CHAOS: Record<string, ArCard> = {
  'rule-apocalypse': { name: 'نهاية القواعد', text: 'دمّر كل لعنة ومكافأة فعّالة.' },
  'total-exchange': { name: 'التبادل الشامل', text: 'يمرّر الجميع يدهم كاملة في اتجاه اللعب الحالي.' },
  'mass-draw': { name: 'سحب جماعي', text: 'يسحب كل خصم بطاقتين.' },
  'random-fate': { name: 'القدر العشوائي', text: 'اختر خصماً. أعطه من 1 إلى 5 بطاقات عشوائية.' },
  'curse-storm': { name: 'عاصفة اللعنات', text: 'يتلقى كل خصم لعنة مختارة عشوائياً.' },
  'clean-slate': { name: 'صفحة بيضاء', text: 'أزل كل لعنة فعّالة عليك.' },
  'hand-trim': { name: 'تقليم اليد', text: 'اختر حتى 3 بطاقات من يدك وتخلّص منها.' },
  'boon-theft': { name: 'سرقة النعمة', text: 'اسرق مكافأة فعّالة من خصم وخذ فائدتها.' },
  'curse-reversal': { name: 'ارتداد اللعنة', text: 'أعد إحدى لعناتك الفعّالة إلى صاحبها الأصلي.' },
  'reality-break': { name: 'كسر الواقع', text: 'العب بطاقة رقم أو حركة إضافية، متجاهلاً قواعد التطابق.' },
};

export const AR_COLORS: Record<string, string> = {
  red: 'الأحمر',
  blue: 'الأزرق',
  green: 'الأخضر',
  yellow: 'الأصفر',
  black: 'الأسود',
};
