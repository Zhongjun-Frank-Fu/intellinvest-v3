/** Strip HTML tags from user-provided text to prevent XSS (QA-03-S02). */
export function stripHtml(s: string): string {
  return s.replace(/<[^>]*>/g, '');
}
