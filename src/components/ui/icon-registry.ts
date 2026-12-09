import {
  AlignLeft, Archive, ArrowDownUp, AtSign, Barcode, Bell, Bookmark, Box, CalendarDays, ChartBar, ChevronLeft,
  Circle, CircleCheck, CircleChevronDown, CircleDashed, CircleUser, Clock, Database, EyeOff, Factory, FileText,
  Filter, Flag, Flame, Folder, Gauge, GitBranch, Globe, Hash, Heart, IdCard, Leaf, Link, List, Lock, Mail, MapPin,
  MessageCircle, MousePointerClick, Package, Paperclip, Phone, RefreshCw, Rocket, Rows3, Server, Shield, Sparkles,
  SquareCheck, Star, Tag, Target, TrendingUp, Users, Wrench, WrapText, Zap,
  type LucideIcon,
} from "lucide-react";

/**
 * The icons the table can show, imported statically.
 *
 * The library loaded icons by name through lucide-react/dynamic, which makes the bundler emit a chunk for every one
 * of the ~1,800 icons: the Parts page compiled 6,600 modules and took ~20 s in dev. This app only ever uses the
 * names below, so they are imported directly and anything unknown falls back to a plain circle.
 */
export const ICONS: Record<string, LucideIcon> = {
  "align-left": AlignLeft, archive: Archive, "arrow-down-up": ArrowDownUp, "at-sign": AtSign, barcode: Barcode,
  bell: Bell, bookmark: Bookmark, box: Box, "calendar-days": CalendarDays, "chart-bar": ChartBar,
  "chevron-left": ChevronLeft, circle: Circle, "circle-check": CircleCheck, "circle-chevron-down": CircleChevronDown,
  "circle-dashed": CircleDashed, "circle-user": CircleUser, clock: Clock, database: Database, "eye-off": EyeOff,
  factory: Factory, "file-text": FileText, filter: Filter, flag: Flag, flame: Flame, folder: Folder, gauge: Gauge,
  "git-branch": GitBranch, globe: Globe, hash: Hash, heart: Heart, "id-card": IdCard, leaf: Leaf, link: Link,
  list: List, lock: Lock, mail: Mail, "map-pin": MapPin, "message-circle": MessageCircle,
  "mouse-pointer-click": MousePointerClick, package: Package, paperclip: Paperclip, phone: Phone,
  "refresh-cw": RefreshCw, rocket: Rocket, "rows-3": Rows3, server: Server, shield: Shield, sparkles: Sparkles,
  "square-check": SquareCheck, star: Star, tag: Tag, target: Target, "trending-up": TrendingUp, users: Users,
  wrench: Wrench, "wrap-text": WrapText, zap: Zap,
};

export type IconName = string;
export const iconNames = Object.keys(ICONS);
export const iconFor = (name: string): LucideIcon => ICONS[name] ?? Circle;
