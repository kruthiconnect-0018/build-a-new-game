import {
  BatteryCharging,
  Bomb,
  CloudLightning,
  Copy,
  Flame,
  Footprints,
  Heart,
  HeartPulse,
  Magnet,
  Maximize,
  MoveRight,
  RefreshCw,
  Shield,
  Timer,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { UpgradeId } from '../game/upgrades';

const ICONS: Record<UpgradeId, LucideIcon> = {
  cell: BatteryCharging,
  quick: Zap,
  long: MoveRight,
  wide: Maximize,
  legs: Footprints,
  plating: Heart,
  shock: Bomb,
  arc: CloudLightning,
  echo: Copy,
  mirror: RefreshCw,
  magnet: Magnet,
  wind: HeartPulse,
  aegis: Shield,
  focus: Timer,
  overclock: Flame,
};

export function UpgradeIcon({ id, className }: { id: UpgradeId; className?: string }) {
  const Icon = ICONS[id];
  return <Icon className={className} />;
}
