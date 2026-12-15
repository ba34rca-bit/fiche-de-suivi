interface WhatsAppIconProps {
  className?: string;
}

export function WhatsAppIcon({ className = 'w-3.5 h-3.5' }: WhatsAppIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
      <path d="M9.5 9.2c.2.9.9 2.2 2 3.3 1.1 1.1 2.4 1.8 3.3 2 .4.1.9-.2 1.1-.6l.3-.5c.1-.3 0-.6-.2-.8l-1.2-.8c-.3-.2-.6-.1-.8.1l-.4.4c-.9-.4-1.8-1.3-2.2-2.2l.4-.4c.2-.2.3-.5.1-.8l-.8-1.2c-.2-.2-.5-.3-.8-.2l-.5.3c-.4.2-.7.7-.6 1.1z" />
    </svg>
  );
}
