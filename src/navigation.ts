export const pages = [
  { name: 'History', icon: 'history', description: 'Saved finished job attempts.' },
  { name: 'Queue', icon: 'queue', description: 'Manage output jobs for this session.' },
  { groupStart: true, name: 'Downloader', icon: 'download', description: 'Inspect a media link or browser source and download it in the format you choose.' },
  { name: 'Converter', icon: 'convert', description: 'Convert a local file to a supported format.' },
  { name: 'Images to PDF', icon: 'images', description: 'Arrange images and create one PDF.' },
  { name: 'Merge PDF', icon: 'document', description: 'Combine PDF pages in file order.' },
  { name: 'Sign PDF', icon: 'sign', description: 'Add text or a signature to a PDF and save an edited copy.' },
  { name: 'Settings', icon: 'settings', description: 'Appearance, history and browser companion preferences.' },
] as const;
export type PageName = (typeof pages)[number]['name'];
export const isConversionPage = (page: PageName) => page === 'Converter' || page === 'Images to PDF' || page === 'Merge PDF';
export const isFeaturePage = (page: PageName) => isConversionPage(page) || page === 'Downloader' || page === 'Sign PDF';
