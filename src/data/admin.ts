import { adminAsset } from "@/data/adminAssets";

export type AdminNavItem = {
  href: string;
  label: string;
  icon: string;
  iconSrc?: string;
  description?: string;
};

export const adminPrimaryNavigation: AdminNavItem[] = [
  {
    href: "/admin",
    label: "Dashboard",
    icon: "⌂",
    iconSrc: adminAsset.dashboard,
  },
  {
    href: "/admin/stories",
    label: "Stories",
    icon: "✍",
    iconSrc: adminAsset.stories,
    description: "Articles, travel notes and drafts",
  },
  {
    href: "/admin/portfolio",
    label: "Portfolio",
    icon: "▧",
    iconSrc: adminAsset.portfolio,
    description: "Photos, categories and galleries",
  },
  {
    href: "/admin/videos",
    label: "Videos",
    icon: "▷",
    iconSrc: adminAsset.videos,
    description: "Vimeo films and thumbnails",
  },
{
    href: "/admin/newsletters",
    label: "Newsletters",
    icon: "✉",
    iconSrc: adminAsset.forms_emails,
    description: "Create, preview and send campaigns",
},
  {
    href: "/admin/watermark",
    label: "Add watermark",
    icon: "◉",
    description: "Batch watermark, resize and export photos",
  },
  {
    href: "/admin/albums",
    label: "Client albums",
    icon: "▱",
    iconSrc: adminAsset.clients_album,
    description: "Private albums and access",
  },
  {
    href: "/admin/clients",
    label: "Clients",
    icon: "♙",
    iconSrc: adminAsset.clients,
    description: "Contacts, notes and private links",
  },
];

export const adminSiteNavigation: AdminNavItem[] = [
  {
    href: "/admin/site",
    label: "Website Pages",
    icon: "▦",
    iconSrc: adminAsset.website_page,
    description: "Home, About, Contact...",
  },
  {
    href: "/admin/navigation",
    label: "Navigation",
    icon: "☰",
    iconSrc: adminAsset.navigation,
    description: "Menu, footer and links",
  },
  {
    href: "/admin/appearance",
    label: "Appearance",
    icon: "◐",
    iconSrc: adminAsset.appearance,
    description: "Logo, splashscreen and identity",
  },
  {
    href: "/admin/seo",
    label: "SEO",
    icon: "⌁",
    iconSrc: adminAsset.seo_settings,
    description: "Titles, descriptions and Open Graph",
  },
  {
    href: "/admin/forms",
    label: "Forms & emails",
    icon: "✉",
    iconSrc: adminAsset.forms_emails,
    description: "Messages, newsletter and contact",
  },
];

export const adminStats = [
  {
    label: "Create a Newsletter",
    value: "24",
    detail: "8 published",
    icon: "✉",
    iconSrc: adminAsset.stories,
  },
  {
    label: "Create a Newsletter",
    value: "156",
    detail: "12 new",
    icon: "✉",
    iconSrc: adminAsset.portfolio,
  },
  {
    label: "Create a Newsletter",
    value: "7",
    detail: "3 published",
    icon: "✉",
    iconSrc: adminAsset.videos,
  },
  {
    label: "Create a Newsletter",
    value: "18",
    detail: "2 pending",
    icon: "✉",
    iconSrc: adminAsset.clients_album,
  },
  {
    label: "Create a Newsletter",
    value: "23",
    detail: "1 new",
    icon: "✉",
    iconSrc: adminAsset.clients,
  },
];

export const adminRecentItems = [
  {
    type: "Story",
    title: "A meeting in the heart of the savanna",
    status: "Published",
    date: "June 12, 2024",
    image: "/images/stories/featured_elephants_01.png",
  },
  {
    type: "Portfolio",
    title: "Wild escape in Iceland",
    status: "Draft",
    date: "June 10, 2024",
    image: "/images/portfolio/hero_landscape_01.png",
  },
  {
    type: "Video",
    title: "The blue giants",
    status: "Published",
    date: "June 8, 2024",
    image: "/images/videos/featured_film_01.png",
  },
  {
    type: "Portfolio",
    title: "On the roads of Patagonia",
    status: "Draft",
    date: "June 6, 2024",
    image: "/images/portfolio/recent_01.png",
  },
];

export const adminRecentAlbums = [
  {
    title: "Claire & Julien wedding",
    photos: "23 photos",
    status: "Published",
    image: "/images/clients/album_01.png",
  },
  {
    title: "Martin family",
    photos: "45 photos",
    status: "Pending",
    image: "/images/clients/album_02.png",
  },
  {
    title: "Norway journey",
    photos: "62 photos",
    status: "Published",
    image: "/images/clients/album_03.png",
  },
];

export const adminActivities = [
  "New client added — Camille Dupont",
  "New album created — Claire & Julien wedding",
  "Story published — A meeting in the heart of the savanna",
  "New contact form message",
  "Video published — Iceland behind the scenes",
];

export const adminQuickActions = [
  {
    label: "Create a Newsletter",
    href: "/admin/newsletters/new",
    icon: "✉",
    iconSrc: adminAsset.forms_emails,
  },
  {
    label: "Add Portfolio",
    href: "/admin/portfolio/new",
    icon: "▧",
    iconSrc: adminAsset.portfolio,
  },
  {
    label: "Add Story",
    href: "/admin/stories/new",
    icon: "✍",
    iconSrc: adminAsset.stories,
  },
  {
    label: "Add Video",
    href: "/admin/videos/new",
    icon: "▷",
    iconSrc: adminAsset.videos,
  },
  {
    label: "Create Album",
    href: "/admin/albums/new",
    icon: "▱",
    iconSrc: adminAsset.clients_album,
  },
  {
    label: "Edit SEO",
    href: "/admin/seo",
    icon: "⌁",
    iconSrc: adminAsset.seo_settings,
  },
];
