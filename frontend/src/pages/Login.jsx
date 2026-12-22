import { useState } from 'react';
import Icon from '../components/Icon.jsx';
import currencyArtwork from '../assets/images/画板 6.bbdd2043.png';
import { login } from '../service/auth.js';

export default function Login({ onLogin, sessionError }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);

    try {
      const user = await login(username.trim(), password);
      onLogin(user);
    } catch (error) {
      setError(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-screen">
      <div className="login-layout">
        <aside className="login-illustration">
          <div className="login-brand">
            <img src={import.meta.env.BASE_URL + 'kal-logo.svg'} width="48" height="48" alt="" />
            <span>Shopxukal</span>
          </div>
          <img className="login-art" src={currencyArtwork} alt="" />
          <h2>Mua Xu và đạn trong một nơi</h2>
          <p>Chọn gói, thanh toán bằng số dư và theo dõi tiến độ giao hàng.</p>
        </aside>
        <section className="login-panel" aria-labelledby="login-title">
          <div className="login-brand login-brand-mobile">
            <span className="login-brand-mark">
              <img src={import.meta.env.BASE_URL + 'kal-logo.svg'} width="44" height="44" alt="" />
            </span>
            <span>Shopxukal</span>
          </div>
          <header className="login-heading">
            <h1 id="login-title">Đăng nhập</h1>
            <p>Nhập thông tin tài khoản KAL của bạn.</p>
          </header>
          <form className="account-form login-form" onSubmit={submit}>
            <label>
              Tên đăng nhập
              <input name="username" autoComplete="username" value={username}
                onChange={(event) => setUsername(event.target.value)} maxLength={64} required />
            </label>
            <label>
              Mật khẩu
              <span className="password-field">
                <input name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password}
                  onChange={(event) => setPassword(event.target.value)} maxLength={256} required />
                <button type="button" className="password-toggle" aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} aria-pressed={showPassword}
                  onClick={() => setShowPassword((value) => !value)}><Icon name={showPassword ? 'eye-off' : 'eye'} /></button>
              </span>
            </label>
            {(error || sessionError) && <p className="notice error" role="alert">{error || sessionError}</p>}
            <button className="primary login-submit" type="submit" disabled={submitting}>
              {submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
