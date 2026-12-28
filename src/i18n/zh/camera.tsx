import type { Words } from '../types.ts';

/*
 * The condition check's verdicts, reasons and notes are written in English by the card-scanner
 * library. `scan.said` below turns each one into Chinese: fixed sentences by their exact text,
 * sentences with figures in them by their shape. One it doesn't know is shown as the library wrote it.
 */
const SAID: Record<string, string> = {
  // A check's reasons.
  'Measured against equal borders, which is how nearly every card is drawn. Left to right can be leaned on more than top to bottom.': '按四边等宽的边框来衡量，几乎所有卡都是这样设计的。左右的数值比上下更可靠。',
  'The border could not be made out clearly enough to measure the centring.': '边框不够清晰，无法测量居中度。',
  "Two lines could each be the border's edge, so no centring is given.": '有两条线都可能是边框的边线，所以不给出居中度。',
  "The borders found do not add up like a bare card's, so no centring is given. Is it in a sleeve or top-loader?": '找到的边框宽度加起来不像裸卡，所以不给出居中度。是不是套着卡套或卡夹？',
  "The card's own edge could not be pinned down, so no centring is given. A plain surface that contrasts with the card helps.": '卡牌自身的边缘无法确定，所以不给出居中度。换个与卡牌反差大的纯色表面会好些。',
  'No whitening found on the edges and corners that could be read.': '能判读的边缘和卡角都没有发现白边。',
  "The card's own edge could not be told from the surface behind it, so no centring is given. Put it on a surface that contrasts with the card.": '卡牌的边缘和背景分不出来，所以不给出居中度。换个与卡牌反差大的表面。',
  'No border line could be made out on this front, so no centring is given. If its border is dark, or the same shade as the frame inside it, there is nothing to measure here: the back always has a border.': '这张正面找不到边框线，所以不给出居中度。如果边框是深色的，或者和里面的图框颜色相近，这里就没有可测的线：背面一定有边框。',
  'The border could not be made out in this picture, so no centring is given. More light and a darker plain surface help.': '这张照片里边框看不清，所以不给出居中度。补点光，换个深一些的纯色表面会好些。',
  'Whitening was not read on this front. It does not show on a silver or white border, nor where white print runs out to the edge. The back shows it best.': '这张正面没有判读白边：银色或白色边框上看不出来，白色图案一直印到卡边时也分不清。背面看得最清楚。',
  'Dots are easiest to find in the dark blue; on the pale swirls a white one hardly shows.': '深蓝色区域的白点最容易找到；浅色漩涡上的白点几乎看不出来。',
  // How far to trust a reading, in one line.
  'Good reading': '读数可靠',
  'Card edge lost against the surface behind it': '卡牌边缘和背景分不出来',
  'No border line found: try the back': '找不到边框线：试试背面',
  'Border not clear: more light, darker surface': '边框不清楚：补点光，换深色表面',
  // What limits a reading.
  'The card lies on its side in the picture. Which end is its top is a guess, so left and right, and top and bottom, may be the other way round.': '照片里卡是横着放的。哪头是上只能猜，所以左右和上下可能是反的。',
  'The card is small in the picture, so each pixel counts for more. Fill more of the picture with it, all four corners in view.': '卡在照片里比较小，每个像素的影响更大。让卡占满画面多一些，四个角都要入镜。',
  'The card looks tilted in the picture. Square-on from above gives truer figures.': '照片里卡看起来是斜的。从正上方正对着拍，数值更准。',
  "The border is the colour of the surface behind the card. That is either a sleeve's clear edge or a pale border on a pale surface, and the picture cannot say which. Out of any sleeve, on a dark surface, settles it.": '边框和卡牌后面的表面颜色一样。这可能是卡套的透明边，也可能是浅色边框放在浅色表面上，照片分不出来。取出卡套，放在深色表面上再测就清楚了。',
  'This may be in a sleeve or top-loader, or the border lines found are not the right ones. Out of the sleeve, on a plain surface, gives figures to lean on.': '可能套着卡套或卡夹，也可能找到的边框线不对。取出卡套，放在纯色表面上，数值才可靠。',
  "The card's own edge could not be told from the surface behind it on some side. A surface that contrasts with the card helps.": '卡牌有一侧的边缘和背景分不出来。换个与卡牌反差大的表面会好些。',
  "The card's edge is faint against this surface, so the outline is less sure than usual. A dark plain surface shows a pale-bordered card best.": '卡牌边缘在这个表面上不明显，轮廓没有平时那么确定。浅色边框的卡放在深色纯色表面上最清楚。',
  "The card's edge was not clear against the surface (or a shadow lies beside it), so the outline may be a line printed on the card. A dark plain surface, with the light from above, gives an outline to lean on.": '卡牌边缘和表面分得不清（或者旁边有阴影），轮廓可能是印在卡上的一条线。放在深色纯色表面上，光从上方照，轮廓才可靠。',
  'The surface behind is light: only bright whitening shows against it, so edges with none found were left unread. A dark surface is better.': '背景偏浅：只有明显的白边才看得出来，所以没发现白边的边缘算作未判读。深色表面更好。',
  'The picture is too soft to read edge wear. Hold the phone a little further away and let it focus.': '照片太虚，读不出边缘磨损。手机拿远一点，等它对好焦。',
  'The picture is soft. Hold the phone a little further away and let it focus.': '照片有点虚。手机拿远一点，等它对好焦。',
  'The card is small in the picture: move closer for figures you can lean on.': '卡在照片里太小：靠近些，数值才可靠。',
  'The card was held at an angle. Square-on gives truer figures.': '卡是斜着拍的。正对卡面拍，数值更准。',
  "A second edge runs close to the card's on one side. If that is a mat, a sleeve or a top-loader rather than a line printed on the card, the centring is off by up to the amount shown.": '卡的一侧紧挨着另一条边线。如果那是垫子、卡套或卡夹，而不是印在卡上的线，居中度的误差最大可能达到所示数值。',
  'This may be in a sleeve or top-loader. Take the card out: plastic edges shift every figure.': '可能套着卡套或卡夹。把卡取出来：塑料边缘会让每个数值都有偏差。',
  'The surface behind is near-white, which cannot be told from whitening at the very edge: the edges beside it were not read. A darker plain surface is better.': '背景接近白色，和卡边的白边分不出来：挨着它的边缘没有判读。换个深一些的纯色表面更好。',
  'There is glare on the card. Tilt it until the light is off it.': '卡面有反光。倾斜一下，避开光源。',
  'Scratches and print lines do not show in a straight-on picture. Tilt the card under one bright light and look along its surface.': '正面直拍看不出划痕和印刷线。把卡斜放在一盏亮灯下，顺着卡面看。',
  // Two checks compared.
  'One is a front and one a back: compare the same side of each.': '一张是正面，一张是背面：要比较同一面。',
  'These two could not be compared': '这两张无法比较',
  'Nothing to choose between them': '两张不相上下',
  'Top-to-bottom centring was not compared: on fronts it is the less sure of the two.': '没有比较上下居中度：正面的上下数值不如左右可靠。',
  'Centring could only be measured on one of them, so it was not compared.': '只有一张测出了居中度，所以没有比较。',
  'Centring was measured against different things on the two, so it was not compared.': '两张的居中度衡量基准不同，所以没有比较。',
  'Centring could not be measured on either.': '两张都测不出居中度。',
  'Whitening is about the same.': '白边差不多。',
  'Whitening could not be read well enough on both to compare.': '两张的白边判读得不够清楚，无法比较。',
  'Whitening could not be read on enough of both to compare.': '两张都读到的部分太少，白边无法比较。',
  'The two were not read in the same direction, so centring was not compared.': '两张读出的方向不同，所以没有比较居中度。',
};

/** The second half of "Fair reading: soft picture". */
const DOUBT: Record<string, string> = {
  "the card's edge is unsure": '卡牌边缘不确定',
  'card edge faint on this surface': '卡牌边缘在这个表面上不明显',
  'looks sleeved': '像是套着卡套',
  'borders do not add up': '边框宽度对不上',
  'border looks like the surface': '边框和背景颜色相近',
  'two lines could be the border': '有两条线都可能是边框',
  'another line beside the border': '边框旁还有一条线',
  'border is not plain': '边框不是纯色',
  'card is small in the picture': '卡在照片里太小',
  'card held at an angle': '卡是斜着拍的',
  'border line is faint': '边框线不明显',
  'border line is blurred': '边框线模糊',
  'soft picture': '照片有点虚',
  'pictures disagree': '几张照片的结果不一致',
  'borders barely add up': '边框宽度勉强对得上',
  'a second edge beside the card': '卡牌旁还有一条边线',
  'glare on the card': '卡面有反光',
  'only one direction read': '只读出一个方向',
};
const trustNote = (note: string): string | null => {
  const m = /^(Fair reading|Rough guide only): (.+)$/.exec(note);
  return m ? `${m[1] === 'Fair reading' ? '读数尚可' : '仅供粗略参考'}：${DOUBT[m[2]!] ?? m[2]}` : (SAID[note] ?? null);
};
const AXIS: Record<string, string> = { 'left to right': '左右', 'top to bottom': '上下' };

const WAY: Record<string, string> = { left: '左', right: '右', up: '上', down: '下', top: '上', bottom: '下', higher: '上', lower: '下', 'further left': '左', 'further right': '右' };
const CORNER: Record<string, string> = { 'top-left': '左上', 'top-right': '右上', 'bottom-right': '右下', 'bottom-left': '左下' };
const WEAR: Record<string, string> = { 'edge and corner': '边缘和卡角', corner: '卡角', edge: '边缘' };

/** "left edge, top-right corner" → "左边缘、右上角". */
const places = (list: string) =>
  list
    .split(', ')
    .map((p) => {
      const m = /^(\S+) (edge|corner)$/.exec(p);
      if (!m) return p;
      return m[2] === 'edge' ? `${WAY[m[1]!] ?? m[1]}边缘` : `${CORNER[m[1]!] ?? m[1]}角`;
    })
    .join('、');

/** "better centred left to right, 55/45 against 60/40" */
const CENTRED = 'better centred( left to right| top to bottom)?, (\\S+) against (\\S+?)';
const centred = (axis: string | undefined, a: string, b: string) => `${axis ? AXIS[axis.trim()] : ''}居中度更好（${a} 对 ${b}）`;

/** One half of a verdict ("Slightly off-centre: shifted left", "light edge wear", "centring not measured"). */
function verdictPart(whole: string): string | null {
  // "(rough reading)" can follow any part.
  const rough = / \(rough reading\)$/.test(whole);
  const one = verdictCore(whole.replace(/ \(rough reading\)$/, ''));
  return one === null ? null : rough ? `${one}（粗略读数）` : one;
}

function verdictCore(part: string): string | null {
  let m: RegExpExecArray | null;
  if ((m = /^(left to right|top to bottom) not read$/i.exec(part))) return `${AXIS[m[1]!.toLowerCase()]}未读出`;
  if ((m = /^centred (left to right|top to bottom)$/i.exec(part))) return `${AXIS[m[1]!.toLowerCase()]}居中`;
  if (/^looks about centred$/i.test(part)) return '看起来大致居中';
  if ((m = /^(slightly )?off-centre: shifted (left|right|up|down)$/i.exec(part))) return `印刷${m[1] ? '略' : ''}偏${WAY[m[2]!.toLowerCase()]}`;
  if ((m = /^(light )?(edge and corner|corner|edge) wear$/i.exec(part))) return `${m[1] ? '轻微' : ''}${WEAR[m[2]!.toLowerCase()]}磨损`;
  if ((m = /^(\d+) white dots?$/i.exec(part))) return `${m[1]} 处白点`;
  if (/^edges could not be read$/i.test(part)) return '边缘无法判读';
  if ((m = /^no edge wear found(?: \((\d+) of 8 unread\))?$/i.exec(part))) return `边缘未见磨损${m[1] ? `（8 处中 ${m[1]} 处未能判读）` : ''}`;
  if (/^centring not measured$/i.test(part)) return '居中度未测量';
  if (/^centring not measurable$/i.test(part)) return '居中度无法测量';
  if (/^looks clean$/i.test(part)) return '看起来干净';
  if ((m = /^looks clean where it could be read \((\d+) of 8 edges and corners unread\)$/i.exec(part))) return `能判读的部分看起来干净（8 处边缘和卡角中 ${m[1]} 处未能判读）`;
  return null;
}

function said(english: string): string {
  const fixed = SAID[english];
  if (fixed) return fixed;
  let m: RegExpExecArray | null;
  const trusted = trustNote(english);
  if (trusted) return trusted;
  // Reasons with figures in them.
  if ((m = /^Centring (?:(\S+) left to right)?(?:, )?(?:(\S+) top to bottom)?(, against this set's own border design)?\. (.+): take it as good to about (\d+) either way\.$/.exec(english)))
    return `居中度：${[m[1] ? `左右 ${m[1]}` : '', m[2] ? `上下 ${m[2]}` : ''].filter(Boolean).join('，')}${m[3] ? '（对照该系列自身的边框设计）' : ''}。${trustNote(m[4]!) ?? m[4]}，误差约 ±${m[5]}。`;
  if ((m = /^(Left to right|Top to bottom) could not be read: (the card's own edge could not be told from the surface behind it|no border line could be made out) there\.$/.exec(english)))
    return `${AXIS[m[1]!.toLowerCase()]}方向没有读出：${m[2]!.startsWith('the card') ? '那里卡牌的边缘和背景分不出来' : '那里找不到边框线'}。`;
  if ((m = /^No plain border could be read on this (front|back), so its centring cannot be measured here\.( Borderless and full-art cards have none: the back always does\.)?$/.exec(english)))
    return `这张卡的${m[1] === 'front' ? '正面' : '背面'}读不出纯色边框，无法测量居中度。${m[2] ? '无边框卡和全图卡没有边框：背面一定有。' : ''}`;
  if ((m = /^(Left to right|Top to bottom) was not read on both, so it was not compared\.$/.exec(english))) return `${AXIS[m[1]!.toLowerCase()]}方向不是两张都读出了，所以没有比较。`;
  if ((m = /^Whitening is about the same on the (\d) edges and corners read on both\.$/.exec(english))) return `两张都读到的 ${m[1]} 处边缘和卡角，白边差不多。`;
  if ((m = /^(.+) shows less whitening where both were read, but some of it could not be read, so whitening was not ranked\.$/.exec(english))) return `${m[1]}在两张都读到的地方白边更少，但它有些地方没读出，所以白边不分高下。`;
  if ((m = new RegExp(`^(.+) is ${CENTRED}; (.+) has less whitening; the other direction was not read on both$`).exec(english))) return `${m[1]}${centred(m[2], m[3]!, m[4]!)}；${m[5]}白边更少；另一个方向不是两张都读出了`;
  if ((m = new RegExp(`^(.+) is ${CENTRED}, but the other direction was not read on both$`).exec(english))) return `${m[1]}${centred(m[2], m[3]!, m[4]!)}，但另一个方向不是两张都读出了`;
  if ((m = /^The picture sits (higher|lower|further left|further right) than this set draws it\.$/.exec(english))) return `图案比该系列的设计偏${WAY[m[1]!]}。`;
  if ((m = /^The picture sits towards the (top|bottom|left|right): the \1 border is the thin one\.$/.exec(english))) return `图案偏${WAY[m[1]!]}：${WAY[m[1]!]}边框较窄。`;
  if ((m = /^This (front|back) has no plain border, so its centring cannot be measured here\.( The back always has one\.)?$/.exec(english))) return `这张卡的${m[1] === 'front' ? '正面' : '背面'}没有纯色边框，无法测量居中度。${m[2] ? '背面一定有边框。' : ''}`;
  if ((m = /^(\d+) white dots? found( in the border)?, ringed on the picture\. Check by eye: dust looks the same\.$/.exec(english))) return `${m[2] ? '边框上' : ''}发现 ${m[1]} 处白点，已在照片上圈出。请自己再看一眼：灰尘看起来也一样。`;
  if ((m = /^No white dots found( in the border)?\.$/.exec(english))) return `${m[1] ? '边框上' : ''}没有发现白点。`;
  if ((m = /^Reflected light hid (\d+)% of (this side|the border), so dots there would be missed\.$/.exec(english))) return `反光遮住了${m[2] === 'the border' ? '边框' : '这一面'}的 ${m[1]}%，那里的白点可能会漏掉。`;
  if ((m = /^Clear whitening: (.+)\.$/.exec(english))) return `明显白边：${places(m[1]!)}。`;
  if ((m = /^A little whitening: (.+)\.$/.exec(english))) return `轻微白边：${places(m[1]!)}。`;
  if ((m = /^Could not be read \(glare, a pale surface behind, or an unclear edge\): (.+)\.$/.exec(english))) return `无法判读（反光、背景太浅或边缘不清）：${places(m[1]!)}。`;
  // Two checks compared. The names are ours (`theOneBefore`, `thisOne`), already in Chinese.
  if ((m = new RegExp(`^(.+) is ${CENTRED}\\.$`).exec(english))) return `${m[1]}${centred(m[2], m[3]!, m[4]!)}。`;
  if ((m = new RegExp(`^(.+) is ${CENTRED}; (.+) has less whitening$`).exec(english))) return `${m[1]}${centred(m[2], m[3]!, m[4]!)}；${m[5]}白边更少`;
  if ((m = new RegExp(`^(.+) looks the better copy: (?:${CENTRED})?(?:, )?(less whitening)?$`).exec(english))) return `${m[1]}品相更好：${[m[3] ? centred(m[2], m[3], m[4]!) : '', m[5] ? '白边更少' : ''].filter(Boolean).join('，')}`;
  if ((m = /^Centring( left to right| top to bottom)? is about the same \((\S+) and (\S+); these two pictures cannot tell differences under (\d+)\)\.$/.exec(english))) return `${m[1] ? AXIS[m[1].trim()] : ''}居中度差不多（${m[2]} 和 ${m[3]}；这两张照片分辨不出 ${m[4]} 以内的差别）。`;
  if ((m = /^(.+) has less whitening on its edges and corners(?: \(the (\d) read on both\))?\.$/.exec(english))) return `${m[1]}边缘和卡角的白边更少${m[2] ? `（两张都读到的 ${m[2]} 处）` : ''}。`;
  // A verdict: one part, or two joined by "; ".
  const parts = english.split('; ').map(verdictPart);
  return parts.every((p) => p !== null) ? parts.join('；') : english;
}

export const scan: Words['scan'] = {
  hints: {
    'show-card': '把卡放进框内',
    'hold-still': '拿稳别动',
    'too-blurry': '模糊：拿远一点',
    checking: '识别中',
    'reading-number': '正在读取编号',
    'not-recognised': '还不确定：试试拿远一点',
    'point-at-code': '对准底部的编号',
    done: '识别成功',
  },
  title: '实时扫描',
  modeLabel: '相机用途',
  scanMode: '扫描',
  conditionMode: '品相',
  gettingList: (percent) => `正在准备卡牌数据，${percent}%`,
  openingCamera: '正在打开相机',
  cantStart: (why) => `相机或扫描器无法启动（${why}）。你仍然可以用照片扫描。`,
  sideLabel: '卡牌的哪一面',
  sideFront: '正面',
  sideBack: '背面',
  takePicture: '拍照',
  measuring: '测量中',
  takeAnother: '再拍一张',
  choosePicture: '选择照片',
  missed: '照片里没找到卡。把卡平放，从正上方拍，四个角都要拍进去。',
  unreadable: '这张照片打不开。请重新拍一张，或选择另一张。',
  howToTitle: (side) => `拍一张${side === 'back' ? '背面' : '正面'}照片`,
  howTo: ['取出卡套，平放在深色表面上', '从正上方拍，四个角都要入镜', '卡占满画面大部分，对好焦', '卡面不要有反光'],
  looksFor: (side) => (side === 'back' ? '测量居中度，并检查整个背面的白边和白点。' : '测量居中度，并检查边框上的白边和白点。银色和白色边框看不出来：请再查一下背面。'),
  isItThis: '是这张吗？',
  whichPrinting: '是哪个版本？',
  whichOne: '是哪一张？',
  nextCard: '下一张',
  noneOfThese: '都不是',
  scanned: (n) => `已扫描 ${n} 张卡`,
  privacy: '不会上传任何内容：卡牌在本设备上识别。新功能，还在试验，结果请自行核对。',
  leftRight: '左 / 右',
  topBottom: '上 / 下',
  notRead: '未读出',
  trust: (note, plusMinus) => `${note} · ±${plusMinus}`,
  parts: { centring: '居中度', edges: '边缘和卡角', dots: '白点' },
  gradeLabel: (letter, score) => `评级 ${letter}，${score} 分（满分 100）`,
  about: (score) => `约 ${score}`,
  letterWords: (letter) => ({ S: '近乎完美', A: '非常好', B: '不错，有小瑕疵', C: '瑕疵明显', D: '瑕疵严重' })[letter],
  weakest: (part) => `主要扣分：${part}`,
  nothingFound: '没有发现瑕疵',
  needsAll: '能判读的部分没有瑕疵。三项都读出才能评 S。',
  fromParts: (n) => `3 项中读出 ${n} 项，其余无法判读`,
  roughScore: '粗略读数：换一张照片，分数可能不同',
  noScore: '这张照片打不出分',
  wholeCard: '整卡',
  centringMeans: '50/50 最完美。55/45 以内仍算顶级居中。',
  dotsUnread: (side) => (side === 'front' ? '没有检查白点：银色或白色边框上看不出来，或者读数太粗略。' : '没有检查白点：读数太粗略，或者照片太虚。'),
  aboutScore: '关于这个评分',
  below: (n) => `低于 ${n}`,
  ownScale: '这是我们自己的评分标准，只根据一张照片，最弱的一项影响最大。不是评级公司的评级。',
  edgeWords: (is) => ({ unread: '这里读不出：请看背面', clean: '没有白边', partly: '能判读的部分没有白边', light: '轻微白边', heavy: '明显白边' })[is],
  dotWords: (n, area) => (n === 0 ? (area === 'whole' ? '未发现' : '边框上未发现') : `发现 ${n} 处`),
  openPicture: '放大查看照片',
  closeLook: '检查过的照片',
  keyBorder: '找到的边框线',
  keyWear: '白边或白点',
  zoomHint: '双指或双击放大',
  hideLines: '隐藏线条',
  showLines: '显示线条',
  refocus: '轻点画面重新对焦',
  compared: '与上一次检查相比',
  theOneBefore: '上一张',
  thisOne: '这一张',
  said,
};

const BASIS = { measured: '按本系列实际统计', matched: '有实际统计，且本系列与之一致', typical: '本系列暂无统计' };

/** Whose count it is, as shared/pulls.ts names it: only the ones with words around the names. */
const SOURCES: Record<string, string> = {
  "TCGplayer's Pitch Black study, as reported by NerdSnack": 'TCGplayer 的 Pitch Black 统计（NerdSnack 报道）',
  'TCGplayer figures for Surging Sparks and Temporal Forces': 'TCGplayer 的 Surging Sparks 和 Temporal Forces 数据',
  "TCGplayer's 1,200-pack opening, as reported by Pokémon Price Tracker": 'TCGplayer 的 1,200 包开包统计（Pokémon Price Tracker 报道）',
  'TCGplayer, as reported by Pokémon Price Tracker': 'TCGplayer（Pokémon Price Tracker 报道）',
};

/** The notes on a set's odds in shared/pulls.ts, by their exact text. A new note shows in English until it is added here. */
const NOTES: Record<string, string> = {
  "Nobody's count for this set was found, so these are the usual figures for the later Scarlet & Violet sets.": '没找到本系列的统计，这里用的是 Scarlet & Violet 后期系列的常见数据。',
  'The count gives no ACE SPEC rate; 1 in 20 is the figure reported for Prismatic Evolutions.': '该统计没有 ACE SPEC 的出货率；每 20 包 1 张是 Prismatic Evolutions 的报道数据。',
  'Special illustration and hyper rare odds are the ones reported for this set (1 in 87 and 1 in 189); the rest are the usual figures for the later Scarlet & Violet sets.': 'Special illustration rare 和 Hyper rare 用的是本系列的报道数据（每 87 包和每 189 包 1 张），其余是 Scarlet & Violet 后期系列的常见数据。',
  'The Poké Ball and Master Ball patterned cards are not counted separately here.': '精灵球和大师球花纹的卡在这里没有单独统计。',
  'TCGplayer found this set matched Pitch Black, which is the one counted.': 'TCGplayer 发现本系列与 Pitch Black 一致，实际统计的是 Pitch Black。',
  'A five-card pack: two ordinary cards, a third that can be an illustration rare or better (or a Classic Collection card), a holo rare or double rare, and always one of the 30 Pikachu. The count gives the chance of each per pack; which slot the Classic card comes in is our guess. The three red, green and blue Mew are far rarer than anything counted: about 1 in 4,063 packs for any of them is one community tally with a single hit in it (TCGplayer found none in over 3,000 packs), and published guesses run from 1 in 700 to 1 in 23,000.':
    '每包 5 张：2 张普通卡；第 3 张可能是 Illustration rare 或更好的卡（也可能是 Classic Collection 的卡）；1 张 Holo Rare 或 Double rare；还必有 30 种 Pikachu 中的 1 张。统计给出的是每包开出各类卡的概率；Classic 卡出在哪个卡位是我们的推测。红、绿、蓝三张 Mew 比统计到的任何卡都稀有得多：“约每 4,063 包出 1 张（三张中任意一张）”只来自一份社区统计，其中仅开出过 1 张（TCGplayer 开了 3,000 多包，一张也没有），公开的各种估计从每 700 包到每 23,000 包 1 张不等。',
  'No large count of Delta Reign exists yet; these are the Pitch Black figures, which the earlier Mega Evolution sets all matched.': '目前还没有 Delta Reign 的大样本统计；这里用的是 Pitch Black 的数据，此前的 Mega Evolution 系列都与它一致。',
};

export const packs: Words['packs'] = {
  intro: '按真实出货率模拟开包。不花一分钱，账单会算出实际要花多少。',
  cents: (n) => `$${(n / 100).toFixed(2)}`,
  billLine: (back, spent, perDollar) => `开出的卡值 ${back}，花费 ${spent}${perDollar ? ` · 每花 $1 收回 ${perDollar}` : ''}`,
  billBar: (percent) => `回本率 ${percent}%`,
  noHits: '没有好卡。',
  hitsLine: (total, parts) => `${total} 张好卡：${parts.map(([n, name]) => `${n} 张 ${name}`).join('、')}。`,
  unpriced: (n) => (n === 0 ? '' : `有 ${n} 张好卡暂无价格，按 $0 计，实际结果会比这好一些。`),
  manyNote: (hits, dry, n, unpriced) => `${hits}${n} 包里有 ${dry} 包没开出比 Holo Rare 更稀有的卡。${unpriced}`,
  faceUp: (name, rarity) => `${name}，${rarity}`,
  faceDown: '一张背面朝上的卡',
  noHitsAbove: '没有好卡：没有比 Holo Rare 更稀有的。',
  noPrice: '暂无价格',
  packCards: (n) => `${n} 张卡`,
  opening: '开包中…',
  open10: (price) => `开 10 包${price ? ` · ${price}` : ''}`,
  openBox: (price) => `开一整盒（36 包）${price ? ` · ${price}` : ''}`,
  openLabel: (set) => `开 ${set} 卡包`,
  gettingReady: '正在准备卡包…',
  swipeOrTap: '滑动或轻点开包',
  dragToTear: '沿卡包顶部横向拖动，撕开卡包',
  perPack: (price) => `每包 ${price} · 模拟`,
  justOpen: '直接开包',
  turnAll: '轻点全部翻开',
  thisPackSimulated: '这一包 · 模拟',
  hitsInPack: '这一包的好卡',
  thisPack: '这一包',
  manyOpened: (n) => `已开 ${n} 包 · 模拟`,
  everyHit: '全部好卡（最好的在前）',
  openAnother: (price) => `再开一包${price ? ` · ${price}` : ''}`,
  session: (n) => `本轮 · ${n} 包`,
  sessionSoFar: (n) => `本轮 · ${n} 包`,
  pullRates: '出货率与价格',
  oddsPercent: (percent) => `${percent}% 的卡包`,
  oddsOneIn: (n) => `约每 ${Number(n) >= 1000 ? Number(n).toLocaleString('en-US') : n} 包 1 张`,
  oddsFrom: (basis, n, link, note) => (
    <>
      <b>{BASIS[basis]}。</b>
      {n ? `数据来自 ${n} 包实际开包：` : '来源：'}
      {link}。{note}
    </>
  ),
  source: (english) => SOURCES[english] ?? english,
  note: (english) => NOTES[english] ?? english,
  notOfficial: (tenCards) => `宝可梦官方不公布英文版的出货率，所以这些是实际开包的统计，不是官方数据。${tenCards ? '每包有 4 张 Common、3 张 Uncommon、2 张 Reverse Holo 和 1 张 Rare 或更高稀有度的卡。' : ''}`,
  money: (market, pack, box) => (
    <>
      <b>关于金额。</b>
      {market ? `本系列未拆封的卡包今天在 TCGplayer 上卖 ${pack}${box ? `，整盒卖 ${box}` : ''}；“花费”就按这个价算。` : `本系列目前没有未拆封的卡包在售，“花费”按常见零售价 ${pack} 计算。`}
      “开出”是好卡今天作为单卡的售价；Common、Uncommon 和普通 Rare 只值几美分，不计入。
    </>
  ),
  newSession: '开始新一轮',
  allSessions: (n, ahead, amount) => `本设备上的每一轮：共 ${n} 包，${ahead ? '赚' : '亏'} ${amount}`,
  sessionRow: (day, month, n) => `${month}月${day}日，${n} 包`,
  sessionMoney: (spent, back) => `花费 ${spent}，开出 ${back}`,
  forget: '清除这些记录',
  estimated: '出货率为估算',
  counted: (n) => `已统计 ${n} 包`,
  packLabel: '一个卡包。沿顶部撕条横向拖动即可撕开，也可以按 Enter 键。',
  litePackLabel: '一个卡包。横向滑动或轻点即可打开。',
  tearHere: '由此撕开 ⟶',
};

export const pages: Words['pages'] = {
  mixed: '混合',
  notSaved: (why) => `未保存：${why}`,
  loading: '正在加载卡页',
  pageFull: '这一页满了。加一页，或先取出一张卡。',
  emptyIntro: '像实体卡册一样，把卡一页一页摆好。可以先把整本按系列排好，也可以自己一页一页排。',
  fillBySet: '按系列排好',
  startEmpty: '从空白页开始',
  pageBefore: '上一页',
  pageNext: '下一页',
  pageOf: (page, total) => `第 ${page} / ${total} 页`,
  onThisPage: (worth) => `本页 ${worth}`,
  doneArranging: '整理完成',
  arrange: '整理',
  titlePlaceholder: '给这一页起个名字（系列、主题…）',
  titleLabel: '本页名称',
  onProfile: '已在主页展示',
  notOnProfile: '未在主页展示',
  choosePages: '主页展示',
  pocketLabel: (name, set, state) => `${name}，${set}${state === 'held' ? '，已拿起' : state === 'pick' ? '，轻点拿起' : ''}`,
  emptyPocket: '空卡位',
  empty: '空',
  moveHere: '移到这里',
  heldHint: '轻点一个卡位，把它移过去（或对调）。也可以按住卡牌拖动。',
  takeOut: '从本页取出',
  putBack: '放回去',
  pocketsLabel: '本页卡位数',
  nPockets: (n) => `${n} 个卡位`,
  addPage: '+ 卡页',
  yesRemove: '确认删除本页',
  keep: '保留',
  removePage: '删除本页',
  yesReplace: '确认替换全部卡页',
  fillAll: '全部按系列重排',
  notPlaced: '还没放进卡页',
  searchThese: '搜索这些卡',
  searchTheseLabel: '搜索还没放进卡页的卡',
  noneMatch: '没有符合的。',
  allPlaced: '卡册里的每张卡都已放进卡页。',
  trayHint: '轻点一张卡，放进下一个空卡位；或按住它，拖到想放的卡位。',
  trayCard: (name, set) => `把 ${name}（${set}）放进下一个空卡位`,
};
