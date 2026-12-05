/**
 * 菜单树构建：从动画清单与第三方注册项拼出层级，并做镜像动画过滤。
 *
 * 不碰 DOM；输入是配置与注册数据，输出是纯对象树。
 * 必须始终成立：同一份输入必得同一棵树，层级顺序稳定。
 * @module dsh-pet/src/shared/menu/tree
 */
import { DISPLAY_HOTKEY_HINTS, DISPLAY_ORDER } from '../display-hotkey.ts';
import { type Animations, type Category, type PetDisplay } from '../types.ts';
import { MENU_LABELS } from './catalog.ts';
import type { MenuBranch, MenuLeaf, MenuMoreItem, MenuNode } from './types.ts';

/** 睡着时仍然放行的菜单动作：维护类、「叫醒它」本身，以及第三方菜单项。
 *  第三方要做什么由它自己决定——真去驱动宠物时会带占用锁调接口，宿主闸门在那一层再判
 *  （锁优先）。在渲染端先拦掉，等于让「更多」里的第三方入口在睡觉时整体失效。 */
const SLEEP_ALLOWED_ACTIONS: readonly string[] = ['sleep', 'wake', 'home', 'set-display', 'reload', 'third-party'];

/** 该菜单动作在睡着时是否放行（两端共用：对话弹窗、待办面板、动作点播都是渲染端行为，宿主闸门拦不到）。 */
export const isSleepAllowedAction = (action: string | undefined): boolean =>
  action !== undefined && SLEEP_ALLOWED_ACTIONS.includes(action);

/** 四个显示位置的菜单文案；键是 {@link DISPLAY_ORDER} 的元素，顺序以那边为准。 */
const DISPLAY_LABELS: Readonly<Record<PetDisplay, string>> = {
  web: '仅网页',
  desktop: '仅桌面',
  both: '两者',
  none: '都不',
};

/** 「显示位置」子菜单：两端注入同一份，文案与设置页的显示位置下拉框一致。
 *  两端各写一份必然漂移，而这一项语义对称：桌面端用它把宠物送走，浏览器端用它送到桌面。
 *  「都不」是单向门（恢复入口是设置页），其余三个值都能从某一端改回来。
 *  右侧键帽由 `1`-`4` 数字键的同一份顺序派生，改顺序只改 {@link DISPLAY_ORDER}。 */
export const displayMenuBranch = (): MenuBranch => ({
  id: 'display',
  label: MENU_LABELS.display,
  children: DISPLAY_ORDER.map((display, index): MenuLeaf => ({
    label: DISPLAY_LABELS[display],
    action: 'set-display',
    display,
    hint: DISPLAY_HOTKEY_HINTS[index],
  })),
});

/** 第三方菜单项统一收在这个一级菜单下（宿主自己的菜单项不进这里）。 */
export const MORE_MENU_LABEL = MENU_LABELS.more;

/** 从 /state 的 sections.menu.data 里读出本端要显示的第三方菜单项。
 *  target 等于本端身份或 both 才收；target 缺失或不认识时按 both 处理——老宿主没有这个字段，
 *  宁可在两端都显示，也不要让一个正在用的第三方菜单凭空消失。
 *  快照来自网络，字段一律按「可能不存在」处理：坏条目静默丢弃，不能让一条数据搞崩菜单。 */
export function readMenuItems(data: unknown, surface: 'web' | 'desktop'): MenuMoreItem[] {
  if (!data || typeof data !== 'object') return [];
  const items = (data as { items?: unknown }).items;
  if (!Array.isArray(items)) return [];
  const out: MenuMoreItem[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    // 端过滤：只认三个字面量，其余（缺失 / 写坏）一律当 both
    const rawTarget = rec.target;
    const target = rawTarget === 'web' || rawTarget === 'desktop' || rawTarget === 'both' ? rawTarget : 'both';
    if (target !== 'both' && target !== surface) continue;
    const owner = rec.owner;
    const label = rec.label;
    if (typeof owner === 'string' && owner !== '' && typeof label === 'string' && label !== '') {
      out.push({ owner, label });
    }
  }
  return out;
}

/** 「更多」：第三方菜单项的固定容器；没有第三方项时返回 null，菜单里不出现空的「更多」。
 *
 *  层级只按 label 是否重名决定：label 在全部第三方项里唯一 → 直接平铺（`更多 / 弹弓`）；
 *  label 重名 → 每个 owner 各占一个子菜单（`更多 / owner / label`），靠它区分同名项。
 *  重名只可能跨 owner（同一 owner 内 label 按 Map 去重，见 host/menu 的注册表），子项仍是原
 *  label——点击上报的 (owner, label) 与平铺时完全一致，两端点击处理不用分叉。 */
export function buildMoreBranch(items: readonly MenuMoreItem[]): MenuBranch | null {
  const labelCount = new Map<string, number>();
  for (const item of items) labelCount.set(item.label, (labelCount.get(item.label) ?? 0) + 1);
  const children: MenuNode[] = [];
  // owner → 该 owner 的重名子菜单；第一次遇到它的重名项时按当时顺序插进 children（保持注册顺序）
  const branches = new Map<string, MenuBranch>();
  for (const item of items) {
    if ((labelCount.get(item.label) ?? 0) === 1) {
      children.push({ label: item.label, action: 'third-party', owner: item.owner });
      continue;
    }
    let branch = branches.get(item.owner);
    if (branch === undefined) {
      branch = { label: item.owner, children: [] };
      branches.set(item.owner, branch);
      children.push(branch);
    }
    branch.children.push({ label: item.label, action: 'third-party', owner: item.owner });
  }
  return children.length > 0 ? { id: 'more', label: MORE_MENU_LABEL, children } : null;
}

/** 事件名 → 分类标签（无映射时用事件名本身）。 */
const EVENT_LABELS: Record<string, string> = {
  balance: 'Баланс',
  whisper: 'Бормотание',
  workStatus: 'Статус работы',
};

/** Категории случайных действий: id остаётся ключом, в меню — перевод. */
const CATEGORY_LABELS: Record<string, string> = {
  "才艺表演": "Таланты",
  "模仿动物": "Подражает животным",
  "魔法特效": "Магия",
  "手工节日": "Праздничное рукоделие",
  "吃喝": "Еда и питьё",
  "娱乐休闲": "Отдых и развлечения",
  "日常起居": "Быт",
  "情绪反应": "Эмоции",
  "待机": "Ожидание",
  "龙族特性": "Драконьи повадки",
  "手势互动": "Жесты",
  "武术格斗": "Боевые искусства",
  "运动健身": "Спорт и фитнес",
  "工作状态": "Рабочий статус",
  "换装造型": "Смена образа",
  "礼仪致意": "Этикет и поклоны",
  "碎碎念": "Болтовня",
  "移动": "Передвижение",
  '小动作': 'Мелкие действия',
  '玩耍': 'Игры',
  '吃什么': 'Еда',
  '时节': 'Сезонное',
  '文字': 'Текст',
};

/** Русские подписи анимаций: имя .webm остаётся ключом. */
export const ANIM_LABELS: Record<string, string> = {
	"三球抛接": "Жонглирует тремя шарами",
	"下五子棋": "Играет в гомоку",
	"东张西望": "Оглядывается",
	"中秋赏月吃月饼": "Луна и лунный пряник",
	"优雅女仆舞": "Изящный танец горничной",
	"余额-分文不剩": "Баланс: ни копейки",
	"余额-数金皱眉": "Баланс: считает и хмурится",
	"余额-袋空如洗": "Баланс: кошелёк пуст",
	"余额-金袋叮当": "Баланс: звенит монетами",
	"余额-钱袋如常": "Баланс: всё как обычно",
	"余额-钱袋满溢": "Баланс: кошелёк полон",
	"侧身急躁跑": "Бежит боком, торопится",
	"偷吃零食被抓住": "Попалась со снеком",
	"写代码": "Пишет код",
	"写福字": "Пишет иероглиф «福»",
	"凭空生花": "Выращивает цветы из воздуха",
	"动物环绕": "Вокруг зверята",
	"原地专心玩魔方": "Собирает кубик Рубика",
	"原地小憩沉眠": "Дремлет на месте",
	"原地左转奔跑": "Бежит на месте влево",
	"原地敲击桌面互动": "Стучит по столу",
	"原地漂浮踏步": "Шагает в невесомости",
	"原地跳跃抓碎头顶物品": "Прыгает и ловит предмет",
	"原地蹲下玩玩具汽车": "Катает машинку",
	"原地重力下蹲压缩": "Приседает под тяжестью",
	"变鸽子": "Фокус с голубем",
	"可爱宅舞": "Милый танец",
	"吃Token": "Ест токены",
	"吃冰淇淋融化": "Ест мороженое",
	"吃午餐": "Обедает",
	"吃大闸蟹": "Ест краба",
	"吃年糕": "Ест няньгао",
	"吃早餐": "Завтракает",
	"吃晚餐": "Ужинает",
	"吃汤圆": "Ест танъюань",
	"吃白饭": "Ест рис",
	"吃粽子": "Ест цзунцзы",
	"吃糖葫芦": "Ест танхулу",
	"吃腊八粥": "Ест кашу лаба",
	"吃西瓜": "Ест арбуз",
	"吃重阳糕": "Ест пирог чунъян",
	"吃长寿面": "Ест лапшу долголетия",
	"吃青团": "Ест цинтуани",
	"吃饭·碗饭": "Ест из миски",
	"吃饭团": "Ест онигири",
	"吃饺子": "Ест пельмени",
	"吹气球": "Надувает шарик",
	"吹笛子": "Играет на флейте",
	"哈欠连天": "Зевает",
	"堆雪人": "Лепит снеговика",
	"大口吃零食": "Уплетает снеки",
	"女仆屈膝礼仪": "Реверанс горничной",
	"小幅度原地360度旋转展示": "Поворот на 360°",
	"小提琴演奏": "Играет на скрипке",
	"工作状态-原地踱步张望": "Ходит и оглядывается",
	"工作状态-垂头叹气冒汗": "Вздыхает и потеет",
	"工作状态-忙碌点按": "Стучит по клавишам",
	"工作状态-思考冒泡": "Размышляет",
	"工作状态-清点归档": "Разбирает бумаги",
	"工作状态-雀跃庆祝": "Радуется успеху",
	"开心小跑": "Весело бежит",
	"待机呼吸休闲": "Дышит в покое",
	"悠闲哼歌": "Напевает",
	"扑克魔术": "Карточный фокус",
	"打瞌睡被惊醒": "Вздрагивает ото сна",
	"抽陀螺": "Крутит волчок",
	"拆礼物": "Распаковывает подарок",
	"插茱萸赏菊": "Хризантемы и кизил",
	"摇扇纳凉": "Обмахивается веером",
	"撸猫": "Гладит кота",
	"收红包": "Получает красный конверт",
	"放孔明灯": "Запускает фонарик",
	"放河灯": "Пускает фонарик по воде",
	"放烟花": "Запускает фейерверк",
	"放风筝": "Запускает змея",
	"整体换装试色": "Примеряет наряды",
	"是啊，吃什么": "«Что поесть?»",
	"晨间刷牙": "Чистит зубы",
	"期待开饭": "Ждёт еды",
	"涮火锅": "Ест хого",
	"深度思考碎碎念": "Глубоко задумалась",
	"点击回应-傲娇生气": "Отклик: дуется",
	"点击回应-元气挥手": "Отклик: машет рукой",
	"点击回应-害羞惊讶": "Отклик: смущается",
	"点击回应-开心跃动": "Отклик: радостно прыгает",
	"点击回应-挠痒咯咯笑": "Отклик: хихикает",
	"照镜子": "Смотрится в зеркало",
	"玩水枪": "Играет с водяным пистолетом",
	"玩游戏气急败坏": "Злится в игре",
	"用鲸鱼尾巴拍打地面": "Бьёт хвостом кита",
	"睡觉-开始": "Сон: засыпает",
	"睡觉-循环": "Сон: спит",
	"睡觉-起来": "Сон: просыпается",
	"碎碎念-发呆碎碎念": "Бормочет: мечтает",
	"碎碎念-对屏碎碎念": "Бормочет: смотрит в экран",
	"碎碎念-擦桌碎碎念": "Бормочет: протирает стол",
	"穿针乞巧": "Вдевает нитку",
	"舞狮头": "Танец льва",
	"荡秋千": "Качается на качелях",
	"萌化小幽灵": "Милый призрак",
	"蓝鲸现世": "Является синий кит",
	"蝴蝶蜜蜂环绕头顶开花": "Бабочки и цветы над головой",
	"螃蟹走路": "Ходит как краб",
	"被吓一跳": "Пугается",
	"被落叶淹没": "Засыпана листьями",
	"被鼠标拖拽悬空反馈": "Висит в воздухе",
	"装点圣诞树": "Украшает ёлку",
	"讨糖南瓜灯": "Тыква и конфеты",
	"超大伸懒腰": "Сильно потягивается",
	"踢毽子": "Играет в цзяньцзы",
	"轻快摇摆舞": "Лёгкий танец",
	"轻快记录": "Быстро записывает",
	"骑木马": "Катается на лошадке",
	"鲸鱼吐泡泡特效": "Кит пускает пузыри",
};

/** 把动画名包成叶子。 */
export const leaf = (anim: string): MenuLeaf => ({ label: ANIM_LABELS[anim] ?? anim, anim });

/** 由成品 animations 配置推导菜单树：一级「动作」→ 二级分类 → 三级动画名；空池与空分类自动省略。 */
export function buildMenuTree(animations: Animations): MenuNode[] {
  const groups: MenuNode[] = [];
  const pools: Array<[string, string[]]> = [
    ['Стойка', animations.idle],
    ['Поворот', animations.turn],
    ['Перетаскивание', animations.drag],
    ['Отклик', animations.clicks],
    ['Ходьба', animations.moves.actions.map((m) => m.name)],
  ];
  for (const [label, pool] of pools) {
    if (pool.length) groups.push({ label, children: pool.map(leaf) });
  }
  // 随机动作分类：noMirror 分类照样可点播，播放端朝右时强制朝左（见 isNoMirrorAnimation）
  const cats = (animations.categories ?? []).filter((c) => c.actions.length > 0);
  for (const c of cats) {
    groups.push({ label: CATEGORY_LABELS[c.id] ?? c.id, children: c.actions.map(leaf) });
  }
  // 事件动画：每个事件一个分类，不来自随机链；数组槽位展平为逐个叶子，候选都可点播预览。
  const events = animations.events ?? {};
  for (const key of Object.keys(events)) {
    const pool = events[key] ?? [];
    const names: string[] = [];
    for (const slot of pool) {
      if (typeof slot === 'string') names.push(slot);
      else names.push(...slot);
    }
    if (names.length) groups.push({ label: EVENT_LABELS[key] ?? key, children: names.map(leaf) });
  }
  if (!groups.length) return [];
  return [{ id: 'anim', label: MENU_LABELS.anim, children: groups }];
}

/** 该动画是否属于 noMirror 分类（文字类）：朝右镜像时点播前强制朝左，避免文字镜像。 */
export function isNoMirrorAnimation(categories: Category[], anim: string): boolean {
  return (categories ?? []).some((c) => c.noMirror === true && c.actions.includes(anim));
}
