import { Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
// import LoginPage from './pages/LoginPage.jsx'; // Habilitar cuando esté lista la pantalla de login.
import RegisterPage from './pages/RegisterPage.jsx';
import { useAuth } from './context/AuthContext.jsx';

function ProtectedRoute({ children }) {
  const { usuario } = useAuth();
  if (!usuario) return <Navigate to="/registro" replace />;
  return children;
}

function InicioPage() {
  const { usuario, logout } = useAuth();
  const navigate = useNavigate();

  function cerrarSesion() {
    logout();
    navigate('/registro', { replace: true });
  }

  return (
    <main>
      <h1>Bienvenido/a, {usuario.nombre}</h1>
      <p>Tu sesión está iniciada.</p>
      <button onClick={cerrarSesion}>Cerrar sesión</button>
    </main>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/registro" replace />} />
      {/* <Route path="/login" element={<LoginPage />} /> Habilitar cuando exista LoginPage. */}
      <Route path="/registro" element={<RegisterPage />} />
      <Route path="/inicio" element={<ProtectedRoute><InicioPage /></ProtectedRoute>} />
      <Route path="*" element={<p>Página no encontrada. <Link to="/registro">Ir al registro</Link></p>} />
    </Routes>
  );
}
