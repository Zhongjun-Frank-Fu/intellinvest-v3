export interface ScreenInfo {
  id: string;
  title: string;
  subtitle: string;
  imagePath: string;
  durationInFrames: number;
}

export const screens: ScreenInfo[] = [
  {
    id: '01',
    title: 'Landing Page',
    subtitle: 'AI-Powered Investment Advisory',
    imagePath: '/assets/screens/01-landing-hero.png',
    durationInFrames: 120,
  },
  {
    id: '02',
    title: 'Feature Overview',
    subtitle: '6 Core Modules',
    imagePath: '/assets/screens/02-landing-features.png',
    durationInFrames: 100,
  },
  {
    id: '03',
    title: 'Call to Action',
    subtitle: 'Get Started Free',
    imagePath: '/assets/screens/03-landing-cta.png',
    durationInFrames: 80,
  },
  {
    id: '04',
    title: 'Sign In',
    subtitle: 'Quick Demo Login · 6 User Profiles',
    imagePath: '/assets/screens/04-login.png',
    durationInFrames: 100,
  },
  {
    id: '05',
    title: 'Dashboard',
    subtitle: 'Portfolio Health · Tasks · AI Recommendations',
    imagePath: '/assets/screens/05-dashboard.png',
    durationInFrames: 150,
  },
  {
    id: '06',
    title: 'Investment Strategies',
    subtitle: 'AI-Generated · Performance Metrics · Allocation',
    imagePath: '/assets/screens/06-strategies.png',
    durationInFrames: 140,
  },
  {
    id: '07',
    title: 'AI Chat',
    subtitle: 'Real-time Advisory · Strategy Recommendations',
    imagePath: '/assets/screens/07-chat.png',
    durationInFrames: 140,
  },
  {
    id: '08',
    title: 'Portfolio',
    subtitle: 'Holdings · Allocation · AI Analysis',
    imagePath: '/assets/screens/08-portfolio.png',
    durationInFrames: 120,
  },
  {
    id: '09',
    title: 'Market Intelligence',
    subtitle: 'Live Indices · Top Movers · Stock Quotes',
    imagePath: '/assets/screens/09-market.png',
    durationInFrames: 120,
  },
  {
    id: '10',
    title: 'Reports & Analytics',
    subtitle: 'Performance · Risk Analysis · Export',
    imagePath: '/assets/screens/10-reports.png',
    durationInFrames: 140,
  },
  {
    id: '11',
    title: 'Task Management',
    subtitle: 'AI-Generated Daily Tasks · Progress Tracking',
    imagePath: '/assets/screens/11-tasks.png',
    durationInFrames: 120,
  },
  {
    id: '12',
    title: 'Investment Goals',
    subtitle: 'Target Setting · Progress · Strategy Linking',
    imagePath: '/assets/screens/12-goals.png',
    durationInFrames: 120,
  },
  {
    id: '13',
    title: 'Community',
    subtitle: 'Strategy Sharing · Social Investing',
    imagePath: '/assets/screens/13-community.png',
    durationInFrames: 120,
  },
  {
    id: '14',
    title: 'Settings',
    subtitle: 'Profile · Preferences · Integrations',
    imagePath: '/assets/screens/14-settings.png',
    durationInFrames: 100,
  },
];

export const TRANSITION_FRAMES = 15;
