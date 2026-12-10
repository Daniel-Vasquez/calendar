import { useId, useState, type SyntheticEvent } from 'react';
import { signIn, signUp } from '../auth-client';

type Mode = 'signIn' | 'signUp';

type Props = {
  /** Ruta a la que volver tras entrar. La pone el middleware al desviar aquí. */
  next: string;
};

const FIELD = 'field w-full px-4 py-2.5';

const LABEL = 'mb-1.5 block text-sm font-medium text-ink-soft';

/**
 * Entrar o crear la cuenta, en el mismo formulario. El registro pide el nombre
 * —es el que Better Auth guarda en la colección `user`— y el acceso no.
 */
export default function LoginForm({ next }: Props) {
  const [mode, setMode] = useState<Mode>('signIn');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  /** Ver lo tecleado. Sin confirmar la contraseña, es la forma de no crear la cuenta con una errata. */
  const [reveal, setReveal] = useState(false);
  const nameId = useId();
  const emailId = useId();
  const passwordId = useId();
  const passwordHintId = useId();

  const creating = mode === 'signUp';

  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);

    const result = creating
      ? await signUp.email({ name: name.trim(), email: email.trim(), password })
      : await signIn.email({ email: email.trim(), password });

    if (result.error) {
      setBusy(false);
      setError(translate(result.error.code, result.error.message));
      return;
    }

    // Navegación completa y no `history.pushState`: la cookie de sesión acaba
    // de nacer y la página de destino se pinta en el servidor, que tiene que
    // verla para no rebotar de vuelta aquí.
    window.location.href = next;
  }

  function switchMode() {
    setMode(creating ? 'signIn' : 'signUp');
    setError('');
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {creating && (
        <div>
          <label htmlFor={nameId} className={LABEL}>
            Nombre
          </label>
          <input
            id={nameId}
            type="text"
            required
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={busy}
            placeholder="Cómo quieres que te llame"
            className={FIELD}
          />
        </div>
      )}

      <div>
        <label htmlFor={emailId} className={LABEL}>
          Correo
        </label>
        <input
          id={emailId}
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          disabled={busy}
          placeholder="tu@correo.com"
          className={FIELD}
        />
      </div>

      <div>
        <label htmlFor={passwordId} className={LABEL}>
          Contraseña
        </label>
        <div className="relative">
          <input
            id={passwordId}
            type={reveal ? 'text' : 'password'}
            required
            minLength={8}
            autoComplete={creating ? 'new-password' : 'current-password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            disabled={busy}
            placeholder={creating ? undefined : '••••••••'}
            aria-describedby={creating ? passwordHintId : undefined}
            className={FIELD + ' pr-12'}
          />
          {/* `aria-pressed` y un rótulo fijo: el lector dice «Mostrar
              contraseña, activado», que es más claro que un rótulo que cambia
              entre «mostrar» y «ocultar». */}
          <button
            type="button"
            onClick={() => setReveal((shown) => !shown)}
            aria-pressed={reveal}
            aria-label="Mostrar contraseña"
            title={reveal ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            disabled={busy}
            className="pressable absolute inset-y-1 right-1 flex items-center rounded-lg px-2.5 text-ink-muted hover:bg-edge hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-60"
          >
            <EyeIcon crossed={reveal} />
          </button>
        </div>
        {/* El requisito, a la vista y no solo como marcador: un marcador se
            borra en cuanto se empieza a escribir, justo cuando hace falta. */}
        {creating && (
          <p id={passwordHintId} className="mt-1.5 text-xs text-ink-muted">
            Al menos 8 caracteres.
          </p>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-danger/40 bg-danger-soft px-4 py-2.5 text-sm font-medium text-danger"
        >
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="btn-primary mt-1"
      >
        {busy ? 'Un momento…' : creating ? 'Crear cuenta' : 'Entrar'}
      </button>

      <p className="text-center text-sm text-ink-muted">
        {creating ? '¿Ya tienes cuenta?' : '¿Primera vez?'}{' '}
        <button
          type="button"
          onClick={switchMode}
          className="rounded font-semibold text-accent-ink-strong underline underline-offset-2 hover:text-accent-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
        >
          {creating ? 'Entrar' : 'Crear una cuenta'}
        </button>
      </p>
    </form>
  );
}

/**
 * Los códigos de Better Auth vienen en inglés y algunos son crípticos. Se
 * traducen los que alguien va a ver de verdad; el resto cae en su mensaje
 * original, que es más útil que un "algo ha fallado".
 */
/** Un ojo, tachado cuando lo tecleado está a la vista. */
function EyeIcon({ crossed }: { crossed: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.75" />
      {crossed && <path d="M4 4l16 16" />}
    </svg>
  );
}

function translate(code: string | undefined, fallback: string | undefined): string {
  switch (code) {
    case 'INVALID_EMAIL_OR_PASSWORD':
      return 'Correo o contraseña incorrectos.';
    case 'USER_ALREADY_EXISTS':
      return 'Ya hay una cuenta con ese correo. Prueba a entrar.';
    case 'PASSWORD_TOO_SHORT':
      return 'La contraseña necesita al menos 8 caracteres.';
    case 'INVALID_EMAIL':
      return 'Ese correo no tiene buena pinta.';
    default:
      return fallback || 'No se pudo completar la operación.';
  }
}
