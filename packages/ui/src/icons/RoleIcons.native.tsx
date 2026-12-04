import Svg, { Path, Rect } from 'react-native-svg';

// The shield of a role, filled with its color so the color shows, and the lock of the roles that
// cannot be moved (SCRUM-65). The same drawings as RoleIcons.tsx.

export const ShieldIcon = ({ size = 16, color = '#99aab5' }: { size?: number; color?: string }) => (
  <Svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={color}
    stroke={color}
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    testID="shield-icon"
  >
    <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
  </Svg>
);

export const LockIcon = ({ size = 16, color = '#b9bbbe' }: { size?: number; color?: string }) => (
  <Svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    testID="lock-icon"
  >
    <Rect x="5" y="11" width="14" height="10" rx="2" />
    <Path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </Svg>
);
