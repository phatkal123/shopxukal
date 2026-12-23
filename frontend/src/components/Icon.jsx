const paths = {
  bolt: <path d="m13 2-9 11h7l-1 9 10-12h-7l1-8Z" />,
  refresh: <path d="M20.5 8A9 9 0 0 0 5 5.5L3 8m0-5v5h5M3.5 16A9 9 0 0 0 19 18.5l2-2.5m0 5v-5h-5" />,
  history: (
    <>
      <path d="M3 12a9 9 0 1 0 2.5-6.2L3 8M3 3v5h5" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  account: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <circle cx="9" cy="9" r="2" />
      <path d="M5.5 16a3.5 3.5 0 0 1 7 0M15 9h3M15 13h3" />
    </>
  ),
  sidebar: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M9 4v16m4-11 3 3-3 3" />
    </>
  ),
  wallet: (
    <>
      <rect x="3" y="5" width="18" height="15" rx="3" />
      <path d="M3 8V5a2 2 0 0 1 2-2h12M21 11h-6a2 2 0 0 0 0 4h6m-6-2h.01" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9a2.5 2.5 0 0 1 5 0c0 2-2.5 2-2.5 4m0 3h.01" />
    </>
  ),
  'chevron-down': <path d="m6 9 6 6 6-6" />,
  alert: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v6m0 4h.01" />
    </>
  ),
  'chevron-right': <path d="m9 18 6-6-6-6" />,
  arrow: <path d="M4 12h16m-6-6 6 6-6 6" />,
  'external-link': <path d="M13 5h6v6m0-6-9 9M19 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m16 16 4 4" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
  minus: <path d="M5 12h14" />,
  tag: <><path d="M3 4h8l10 10-7 7L4 11Z" /><circle cx="8" cy="8" r="1" /></>,
  edit: (
    <path d="m14 5 5 5M4 20l5-1L20 8a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L5 15l-1 5Z" />
  ),
  trash: <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  receipt: (
    <path d="M5 3l2 2 3-2 2 2 3-2 2 2 2-2v18l-2-2-3 2-2-2-3 2-2-2-2 2V3ZM9 9h6M9 13h6M9 17h3" />
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3" />
      <path d="M5 21v-2a7 7 0 0 1 14 0v2" />
    </>
  ),
  logout: <path d="M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5m6-5 5-4-5-4m-8 4h13" />,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></>,
  'eye-off': <><path d="m3 3 18 18M10.6 5.1 12 5c6.5 0 10 7 10 7a16 16 0 0 1-3.3 4.2M6.3 6.3A16 16 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 4-.8" /></>,
  check: <path d="m5 12 4 4L19 6" />,
};

export default function Icon({ name, size = 20, className = '' }) {
  return (
    <svg
      className={'icon ' + className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}
