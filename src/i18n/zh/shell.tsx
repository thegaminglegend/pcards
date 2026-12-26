import type { Words } from '../types.ts';

export const common: Words['common'] = {
  back: '返回',
  done: '完成',
  cancel: '取消',
  save: '保存',
  close: '关闭',
  loading: '加载中',
  wishList: '心愿单',
  binder: '卡册',
  settings: '设置',
  you: '我',
  friends: '好友',
  notNow: '暂不',
  decline: '拒绝',
  // The space after the number is a no-break space, so the count never splits over two lines.
  cards: (n) => `${n}\u00a0张卡`,
  setCards: (n) => `${n}\u00a0张卡`,
  noMatch: '没有符合的卡牌。',
  pulledFromPack: '开包获得',
  wentWrong: (status) => `出了点问题（${status}）。`,
};

export const app: Words['app'] = {
  sorts: { added: '最近添加', want: '最想要', drop: '跌幅最大', rise: '涨幅最大', high: '价格从高到低', low: '价格从低到高', name: '名称' },
  filters: { all: '全部', dropping: '下跌', rising: '上涨', low: '接近最低', target: '到目标价', pulled: '开出', bought: '购入' },
  whichList: '选择清单',
  packs: '开包',
  people: '卡友',
  peopleWaiting: (n) => `卡友，${n} 个好友申请待处理`,
  scan: '扫描',
  searchCards: '搜索卡牌',
  youLabel: '我：主页、卡友和账号',
  loading: '加载中…',
  wishSum: (n, total) => `${n} 张卡 · ${total}`,
  binderSum: (n) => `${n} 张卡`,
  covers: ' · 走势线和涨跌为近 30 天',
  updating: ' · 正在更新价格…',
  layout: '视图',
  viewCards: '大图',
  viewList: '列表',
  viewPages: '卡页',
  searchBinder: '搜索卡册',
  searchWish: '搜索心愿单',
  searchThis: '搜索这份清单',
  sortBy: '排序方式',
  show: '筛选',
  cantReach: (why) => `连不上服务器：${why}`,
  emptyWish: '心愿单还是空的',
  emptyBinder: '卡册还是空的',
  emptyWishHint: '找到想要的卡，随时留意价格。',
  emptyBinderHint: '添加你已有的卡；心愿单里的卡到手后，也可以移到这里。',
  foot: '价格为 TCGplayer 市场价，以美元计，每隔几小时更新一次。',
  toTop: '回到顶部',
};

export const gallery: Words['gallery'] = {
  pinchHint: '双指捏合，一次看更多卡牌',
  isNew: '刚添加',
  noChange: '无变化',
  flat: '持平',
  atYourPrice: '到目标价',
  nearLow: '接近最低',
  wanted: (n) => `想要程度 ${n}/3`,
  colCard: '卡牌',
  colRange: '近一年价格区间',
  col30: '近 30 天',
  colPrice: '价格',
  colChange: '涨跌',
  target: (price) => `目标价 ${price}`,
  binderValue: '卡册总值',
  today: (change) => <>今日 {change}</>,
  thisMonth: (change) => <>本月 {change}</>,
  atAGlance: '卡册概览',
  threeMonths: '近 3 个月',
  bySource: '价值来源',
  pulled: '开出',
  bought: '购入',
  details: '收藏详情',
};

export const settings: Words['settings'] = {
  title: '设置',
  close: '关闭设置',
  appearance: '外观',
  themes: { system: '跟随系统', light: '浅色', dark: '深色' },
  language: '语言',
  install: '安装为应用',
  installed: '已安装到这台设备，会自动更新。',
  installWhy: '从主屏幕全屏打开，没有地址栏，会自动更新。',
  installButton: '安装应用',
  appleStep1: '用 Safari 打开本页。',
  appleStep2: (b) => (
    <>
      点{b('分享')}，再点{b('添加到主屏幕')}。
    </>
  ),
  menuStep1: '打开浏览器菜单。',
  menuStep2: (b) => (
    <>
      选择{b('安装应用')}或{b('添加到主屏幕')}。
    </>
  ),
  nicknames: '别名',
  nicknamesText: (link) => (
    <>
      搜索能识别宝可梦的别名和中文名。全站共用一份别名表
      {link ? (
        <>
          ：可以{link('list', '在 GitHub 上查看')}，或{link('suggest', '提交新的别名')}。
        </>
      ) : (
        '。想添加新的别名，请联系站长。'
      )}
    </>
  ),
  tour: '新手引导',
  tourWhat: '用几步带你看看各项功能在哪。',
  tourAgain: '再看一遍引导',
  backup: '备份',
  backupWhat: '每天自动备份，保留 30 天。',
  backupGet: '下载备份',
};

export const format: Words['format'] = {
  date: (day, month, year) => `${year ? `${year}年` : ''}${month}月${day}日`,
  months: (n) => `${n} 个月`,
  weeks: (n) => `${n} 周`,
  days: (n) => `${n} 天`,
  noPrice: '这张卡暂时还没有价格。',
  atLowest: '目前是近一年最低价。',
  held: (price, howLong) => `近 ${howLong}一直稳定在 ${price} 左右。`,
};

export const charts: Words['charts'] = {
  howFar: '时间范围',
  ranges: { '1M': '1个月', '3M': '3个月', '6M': '6个月', '1Y': '1年' },
  stillLoading: '这张卡的价格走势还在加载。',
  priceHistory: '价格走势',
  label: (from, to, first, last) => `${from} 至 ${to} 的价格：${first} 到 ${last}`,
  buyAt: (price) => `目标价 ${price}`,
  lowIn: '此期间最低',
  highIn: '此期间最高',
};
