import Icon from './Icon.jsx';

export const tabs = [
  { id: 'create', label: 'Tạo đơn', icon: 'bolt' },
  { id: 'history', label: 'Lịch sử giao dịch', icon: 'history' },
  { id: 'collaborators', label: 'Cộng tác viên', icon: 'user', adminOnly: true },
];

export default function Sidebar({
  user,
  activeTab,
  setActiveTab,
  expanded,
  onToggle,
  onLogout,
  loggingOut,
}) {
  return (
    <aside className="rail">
      <div className="rail-header">
        <div className="brand">
          <span className="brand-mark">
            <img src={import.meta.env.BASE_URL + 'kal-logo.svg'} alt="" width="40" height="40" />
          </span>
          <span className="rail-label">
            KAL
          </span>
        </div>
      </div>
      <nav className="rail-nav" id="navigation" aria-label="Điều hướng chính">
        {tabs.filter((tab) => !tab.adminOnly || user.role === 'ADMIN').map((tab) => (
          <button
            key={tab.id}
            className="nav-item"
            aria-current={activeTab === tab.id ? 'page' : undefined}
            aria-label={tab.label}
            data-tooltip={tab.label}
            onClick={() => setActiveTab(tab.id)}
          >
            <Icon name={tab.icon} size={21} />
            <span className="rail-label">{tab.label}</span>
          </button>
        ))}
      </nav>
      <div className="rail-footer">
        <button
          className="rail-toggle"
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-label={
            expanded ? 'Thu gọn thanh điều hướng' : 'Mở rộng thanh điều hướng'
          }
          aria-controls="navigation"
          data-tooltip={expanded ? 'Thu gọn' : 'Mở rộng'}
        >
          <Icon name="sidebar" />
          <span className="rail-label">{expanded ? 'Thu gọn' : 'Mở rộng'}</span>
        </button>
        <button
          type="button"
          className="rail-logout logout-button"
          onClick={onLogout}
          disabled={loggingOut}
          aria-label={loggingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
          data-tooltip="Đăng xuất"
        >
          <Icon name="logout" size={21} />
          <span className="rail-label">{loggingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}</span>
        </button>
      </div>
    </aside>
  );
}
