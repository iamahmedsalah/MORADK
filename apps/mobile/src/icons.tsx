import ArrowLeft from 'lucide-react-native/icons/arrow-left';
import ArrowRight from 'lucide-react-native/icons/arrow-right';
import Banknote from 'lucide-react-native/icons/banknote';
import Building2 from 'lucide-react-native/icons/building-2';
import Calculator from 'lucide-react-native/icons/calculator';
import Check from 'lucide-react-native/icons/check';
import ChevronDown from 'lucide-react-native/icons/chevron-down';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import ChevronUp from 'lucide-react-native/icons/chevron-up';
import ClipboardList from 'lucide-react-native/icons/clipboard-list';
import Clock from 'lucide-react-native/icons/clock';
import Cookie from 'lucide-react-native/icons/cookie';
import CupSoda from 'lucide-react-native/icons/cup-soda';
import Droplets from 'lucide-react-native/icons/droplets';
import Eye from 'lucide-react-native/icons/eye';
import EyeOff from 'lucide-react-native/icons/eye-off';
import FingerprintPattern from 'lucide-react-native/icons/fingerprint-pattern';
import Globe from 'lucide-react-native/icons/globe';
import House from 'lucide-react-native/icons/house';
import KeyRound from 'lucide-react-native/icons/key-round';
import LayoutGrid from 'lucide-react-native/icons/layout-grid';
import Link2 from 'lucide-react-native/icons/link-2';
import LogIn from 'lucide-react-native/icons/log-in';
import LogOut from 'lucide-react-native/icons/log-out';
import Mail from 'lucide-react-native/icons/mail';
import MapPin from 'lucide-react-native/icons/map-pin';
import Mic from 'lucide-react-native/icons/mic';
import Milk from 'lucide-react-native/icons/milk';
import Minus from 'lucide-react-native/icons/minus';
import Package from 'lucide-react-native/icons/package';
import PackageSearch from 'lucide-react-native/icons/package-search';
import Percent from 'lucide-react-native/icons/percent';
import Plus from 'lucide-react-native/icons/plus';
import Receipt from 'lucide-react-native/icons/receipt';
import RotateCw from 'lucide-react-native/icons/rotate-cw';
import Scale from 'lucide-react-native/icons/scale';
import Search from 'lucide-react-native/icons/search';
import Send from 'lucide-react-native/icons/send';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import ShoppingCart from 'lucide-react-native/icons/shopping-cart';
import SlidersHorizontal from 'lucide-react-native/icons/sliders-horizontal';
import Sparkles from 'lucide-react-native/icons/sparkles';
import Store from 'lucide-react-native/icons/store';
import Tag from 'lucide-react-native/icons/tag';
import Timer from 'lucide-react-native/icons/timer';
import Trash2 from 'lucide-react-native/icons/trash-2';
import TriangleAlert from 'lucide-react-native/icons/triangle-alert';
import Truck from 'lucide-react-native/icons/truck';
import UserRound from 'lucide-react-native/icons/user-round';
import UserRoundPlus from 'lucide-react-native/icons/user-round-plus';
import Wheat from 'lucide-react-native/icons/wheat';
import X from 'lucide-react-native/icons/x';
import { View } from 'react-native';

import { useLocale } from './locale';

const icons = {
  plus: Plus,
  minus: Minus,
  receipt: Receipt,
  store: Store,
  cash: Banknote,
  price: Tag,
  speed: Timer,
  pack: Package,
  warning: TriangleAlert,
  account: UserRound,
  addAccount: UserRoundPlus,
  back: ArrowLeft,
  biometric: FingerprintPattern,
  business: Building2,
  calculate: Calculator,
  cancel: X,
  cart: ShoppingCart,
  catalog: PackageSearch,
  check: Check,
  chevron: ChevronRight,
  chevronLeft: ChevronLeft,
  clock: Clock,
  collapse: ChevronUp,
  compare: Scale,
  cookie: Cookie,
  cupSoda: CupSoda,
  delete: Trash2,
  delivery: Truck,
  droplets: Droplets,
  expand: ChevronDown,
  grid: LayoutGrid,
  hide: EyeOff,
  home: House,
  language: Globe,
  link: Link2,
  login: LogIn,
  logout: LogOut,
  mail: Mail,
  map: MapPin,
  mic: Mic,
  milk: Milk,
  next: ArrowRight,
  orders: ClipboardList,
  password: KeyRound,
  percent: Percent,
  refresh: RotateCw,
  search: Search,
  security: ShieldCheck,
  send: Send,
  show: Eye,
  sliders: SlidersHorizontal,
  sparkles: Sparkles,
  wheat: Wheat,
};

export type IconName = keyof typeof icons;

export function AppIcon({ name, color, size = 20 }: { name: IconName; color: string; size?: number }) {
  const { direction } = useLocale();
  const mirror =
    direction === 'rtl' &&
    (name === 'back' || name === 'next' || name === 'login' || name === 'logout' || name === 'chevron');
  const Icon = icons[name];
  return (
    <View
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={mirror ? { transform: [{ scaleX: -1 }] } : undefined}
    >
      <Icon color={color} size={size} strokeWidth={1.75} />
    </View>
  );
}
