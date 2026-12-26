// The thread's icons, drawn for it on one grid with one line. They stand beside a word or inside a named button.

const PATHS = {
  search: "M20 20l-4.4-4.4M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z",
  plus: "M12 5v14M5 12h14",
  close: "M6.5 6.5l11 11M17.5 6.5l-11 11",
  check: "M5 12.5l4.5 4.5L19 7.5",
  down: "M6.5 9.5L12 15l5.5-5.5",
  left: "M14.5 6.5L9 12l5.5 5.5",
  right: "M9.5 6.5L15 12l-5.5 5.5",
  more: "M5.5 12h.01M12 12h.01M18.5 12h.01",
  settings: "M4 6h10M18 6h2M4 12h2M10 12h10M4 18h8M16 18h4M16 4v4M8 10v4M14 16v4",
  bell: "M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 2H5ZM10.5 21h3",
  file: "M13.5 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8.5Zm0 0v5h5M9 13h6M9 16.5h4",
  today: "M2 6h20M6 6v7M10 6v13M14 6v9M18 6v4",
  list: "M4 6h16M4 12h16M4 18h10",
  months: "M5 20V10M12 20V4M19 20v-7",
  accounts: "M3 10l9-6 9 6M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18",
  repeat: "M4.5 10.5V9A2.5 2.5 0 0 1 7 6.5h11.5m-3-3 3 3-3 3M19.5 13.5V15a2.5 2.5 0 0 1-2.5 2.5H5.5m3 3-3-3 3-3",
  mail: "M4.5 5.5h15A1.5 1.5 0 0 1 21 7v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17V7a1.5 1.5 0 0 1 1.5-1.5ZM3.5 7l8.5 6.5L20.5 7",
  phone: "M21 4l-3 16-6-5-3 3-1-5-5-2Z",
  upload: "M12 15.5v-11M7.5 9L12 4.5 16.5 9M4.5 16.5V18A1.5 1.5 0 0 0 6 19.5h12a1.5 1.5 0 0 0 1.5-1.5v-1.5",
} as const;

export type IconName = keyof typeof PATHS;

interface IconProps {
  name: IconName;
  size?: number;
}

export function Icon({ name, size = 20 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === "more" ? 3 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="shrink-0"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
