import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Junta classes Tailwind resolvendo conflitos (convenção shadcn).
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
