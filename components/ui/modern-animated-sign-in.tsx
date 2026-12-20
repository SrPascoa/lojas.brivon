'use client';

// Adaptado de "modern-animated-sign-in" (21st.dev) para Tailwind v4, o design system
// Atelier Atlântico e formulários com Server Actions (FormData + useActionState).
import {
  forwardRef,
  memo,
  useEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  motion,
  useAnimation,
  useInView,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
} from 'motion/react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';

// ==================== Input ====================
// Contorno com brilho radial que segue o rato.

const Input = memo(
  forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input(
    { className, type, ...props },
    ref,
  ) {
    const radius = 100;
    const [visible, setVisible] = useState(false);
    const mouseX = useMotionValue(0);
    const mouseY = useMotionValue(0);
    const background = useMotionTemplate`radial-gradient(${visible ? `${radius}px` : '0px'} circle at ${mouseX}px ${mouseY}px, var(--color-brivon-blue), transparent 80%)`;

    function handleMouseMove({ currentTarget, clientX, clientY }: React.MouseEvent<HTMLDivElement>) {
      const { left, top } = currentTarget.getBoundingClientRect();
      mouseX.set(clientX - left);
      mouseY.set(clientY - top);
    }

    return (
      <motion.div
        style={{ background }}
        onMouseMove={handleMouseMove}
        onMouseEnter={() => setVisible(true)}
        onMouseLeave={() => setVisible(false)}
        className="group/input rounded-lg p-[2px] transition duration-300"
      >
        <input
          type={type}
          ref={ref}
          className={cn(
            'flex h-11 w-full rounded-md border-none bg-canvas px-3 py-2 text-[15px] text-ink shadow-input transition duration-300',
            'placeholder:text-slate-400 group-hover/input:shadow-none',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/30',
            'disabled:cursor-not-allowed disabled:opacity-50',
            className,
          )}
          {...props}
        />
      </motion.div>
    );
  }),
);
Input.displayName = 'Input';

// ==================== BoxReveal ====================
// O conteúdo aparece por baixo de uma barra que desliza.

type BoxRevealProps = {
  children: ReactNode;
  width?: string;
  boxColor?: string;
  duration?: number;
  overflow?: string;
  position?: 'relative' | 'absolute' | 'fixed' | 'sticky' | 'static';
  className?: string;
};

const BoxReveal = memo(function BoxReveal({
  children,
  width = 'fit-content',
  boxColor,
  duration,
  overflow = 'hidden',
  position = 'relative',
  className,
}: BoxRevealProps) {
  const mainControls = useAnimation();
  const slideControls = useAnimation();
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true });
  // Só depois de montar: o servidor não conhece a preferência e o HTML tem de coincidir.
  const prefersReduced = useReducedMotion();
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => setReduceMotion(Boolean(prefersReduced)), [prefersReduced]);

  useEffect(() => {
    const state = isInView ? 'visible' : 'hidden';
    slideControls.start(state);
    mainControls.start(state);
  }, [isInView, mainControls, slideControls]);

  if (reduceMotion) {
    return <section style={{ position, width }} className={className}>{children}</section>;
  }

  return (
    <section ref={ref} style={{ position, width, overflow }} className={className}>
      <motion.div
        variants={{ hidden: { opacity: 0, y: 75 }, visible: { opacity: 1, y: 0 } }}
        initial="hidden"
        animate={mainControls}
        transition={{ duration: duration ?? 0.5, delay: 0.25 }}
      >
        {children}
      </motion.div>
      <motion.div
        aria-hidden
        variants={{ hidden: { left: 0 }, visible: { left: '100%' } }}
        initial="hidden"
        animate={slideControls}
        transition={{ duration: duration ?? 0.5, ease: 'easeIn' }}
        style={{
          position: 'absolute',
          top: 4,
          bottom: 4,
          left: 0,
          right: 0,
          zIndex: 20,
          background: boxColor ?? 'var(--color-skeleton)',
          borderRadius: 4,
        }}
      />
    </section>
  );
});

// ==================== Ripple ====================
// Círculos concêntricos a pulsar no fundo.

type RippleProps = {
  mainCircleSize?: number;
  mainCircleOpacity?: number;
  numCircles?: number;
  className?: string;
};

const Ripple = memo(function Ripple({
  mainCircleSize = 210,
  mainCircleOpacity = 0.24,
  numCircles = 11,
  className,
}: RippleProps) {
  return (
    <section
      aria-hidden
      className={cn(
        'pointer-events-none absolute inset-0 flex items-center justify-center',
        '[mask-image:linear-gradient(to_bottom,black,transparent)]',
        className,
      )}
    >
      {Array.from({ length: numCircles }, (_, i) => (
        <span
          key={i}
          className="absolute animate-ripple rounded-full border bg-ink/5"
          style={{
            width: `${mainCircleSize + i * 70}px`,
            height: `${mainCircleSize + i * 70}px`,
            opacity: mainCircleOpacity - i * 0.03,
            animationDelay: `${i * 0.06}s`,
            borderStyle: i === numCircles - 1 ? 'dashed' : 'solid',
            borderWidth: '1px',
            borderColor: `rgb(15 23 42 / ${(5 + i * 5) / 100})`,
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
          }}
        />
      ))}
    </section>
  );
});

// ==================== OrbitingCircles ====================

type OrbitingCirclesProps = {
  className?: string;
  children: ReactNode;
  reverse?: boolean;
  duration?: number;
  delay?: number;
  radius?: number;
  path?: boolean;
};

const OrbitingCircles = memo(function OrbitingCircles({
  className,
  children,
  reverse = false,
  duration = 20,
  delay = 10,
  radius = 50,
  path = true,
}: OrbitingCirclesProps) {
  return (
    <>
      {path && (
        <svg aria-hidden xmlns="http://www.w3.org/2000/svg" className="pointer-events-none absolute inset-0 size-full">
          <circle className="stroke-ink/10 stroke-1" cx="50%" cy="50%" r={radius} fill="none" />
        </svg>
      )}
      <section
        style={{ '--duration': duration, '--radius': radius, '--delay': -delay } as React.CSSProperties}
        className={cn(
          'absolute flex size-full transform-gpu animate-orbit items-center justify-center rounded-full border bg-ink/10',
          '[animation-delay:calc(var(--delay)*1000ms)]',
          reverse && '[animation-direction:reverse]',
          className,
        )}
      >
        {children}
      </section>
    </>
  );
});

// ==================== TechOrbitDisplay ====================

type IconConfig = {
  className?: string;
  duration?: number;
  delay?: number;
  radius?: number;
  path?: boolean;
  reverse?: boolean;
  component: () => ReactNode;
};

const TechOrbitDisplay = memo(function TechOrbitDisplay({
  iconsArray,
  text = 'Lojas Brivon',
  center,
}: {
  iconsArray: IconConfig[];
  text?: string;
  /** Conteúdo no centro da órbita (ex.: logótipo); substitui o texto. */
  center?: ReactNode;
}) {
  return (
    <section className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden">
      {center ?? (
        <span className="pointer-events-none whitespace-pre-wrap bg-gradient-to-b from-ink to-slate-300/80 bg-clip-text text-center font-display text-7xl leading-none font-semibold text-transparent">
          {text}
        </span>
      )}
      {iconsArray.map((icon, index) => (
        <OrbitingCircles
          key={index}
          className={icon.className}
          duration={icon.duration}
          delay={icon.delay}
          radius={icon.radius}
          path={icon.path}
          reverse={icon.reverse}
        >
          {icon.component()}
        </OrbitingCircles>
      ))}
    </section>
  );
});

// ==================== AnimatedForm ====================
// Formulário ligado a uma Server Action. Valida no browser antes de enviar
// (o servidor volta a validar tudo).

export type AnimatedField = {
  name: string;
  label: string;
  type: 'text' | 'email' | 'password';
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
  minLength?: number;
  defaultValue?: string;
  /** Outro campo cujo valor este tem de repetir (ex.: confirmar palavra-passe). */
  matches?: string;
};

type AnimatedFormProps = {
  fields: AnimatedField[];
  submitButton: string;
  action: (formData: FormData) => void;
  hidden?: Record<string, string>;
  message?: { error?: string; ok?: string };
  footer?: ReactNode;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(fields: AnimatedField[], form: HTMLFormElement): Record<string, string> {
  const data = new FormData(form);
  const errors: Record<string, string> = {};
  for (const f of fields) {
    const value = String(data.get(f.name) ?? '');
    if (f.required && !value.trim()) errors[f.name] = `Indique ${f.label.toLowerCase()}.`;
    else if (f.type === 'email' && value && !EMAIL_RE.test(value.trim())) errors[f.name] = 'E-mail inválido.';
    else if (f.minLength && value && value.length < f.minLength) errors[f.name] = `Mínimo ${f.minLength} caracteres.`;
    else if (f.matches && value !== String(data.get(f.matches) ?? '')) errors[f.name] = 'As palavras-passe não coincidem.';
  }
  return errors;
}

const AnimatedForm = memo(function AnimatedForm({
  fields,
  submitButton,
  action,
  hidden,
  message,
  footer,
}: AnimatedFormProps) {
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  // Envio manual (em vez de <form action>) para o React não limpar os campos quando o
  // servidor devolve um erro — o utilizador não tem de voltar a escrever o e-mail.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const found = validate(fields, form);
    setErrors(found);
    if (Object.keys(found).length === 0) startTransition(() => action(new FormData(form)));
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col">
      {hidden && Object.entries(hidden).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}

      <section className="mb-2 flex flex-col gap-3">
        {fields.map((field) => {
          const isPassword = field.type === 'password';
          const errorId = `${field.name}-erro`;
          return (
            <section key={field.name} className="flex flex-col gap-2">
              <BoxReveal duration={0.3}>
                <Label htmlFor={field.name}>
                  {field.label} {field.required && <span className="text-red-600" aria-hidden>*</span>}
                </Label>
              </BoxReveal>
              <BoxReveal width="100%" duration={0.3} className="flex w-full flex-col gap-1">
                <section className="relative">
                  <Input
                    id={field.name}
                    name={field.name}
                    type={isPassword && visible[field.name] ? 'text' : field.type}
                    placeholder={field.placeholder}
                    defaultValue={field.defaultValue}
                    autoComplete={field.autoComplete}
                    required={field.required}
                    aria-invalid={Boolean(errors[field.name])}
                    aria-describedby={errors[field.name] ? errorId : undefined}
                    className={isPassword ? 'pr-11' : undefined}
                    onChange={() => errors[field.name] && setErrors(({ [field.name]: _, ...rest }) => rest)}
                  />
                  {isPassword && (
                    <button
                      type="button"
                      onClick={() => setVisible((v) => ({ ...v, [field.name]: !v[field.name] }))}
                      aria-label={visible[field.name] ? 'Esconder palavra-passe' : 'Mostrar palavra-passe'}
                      className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted hover:text-ink"
                    >
                      {visible[field.name] ? <Eye className="size-5" /> : <EyeOff className="size-5" />}
                    </button>
                  )}
                </section>
                <p id={errorId} className="min-h-4 text-xs text-red-600">{errors[field.name]}</p>
              </BoxReveal>
            </section>
          );
        })}
      </section>

      <div aria-live="polite">
        {message?.error && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{message.error}</p>}
        {message?.ok && <p role="status" className="mb-4 rounded-lg bg-emerald-soft px-3 py-2 text-sm text-emerald">{message.ok}</p>}
      </div>

      <BoxReveal width="100%" duration={0.3} overflow="visible">
        <SubmitButton pending={pending}>{submitButton}</SubmitButton>
      </BoxReveal>

      {footer && (
        <BoxReveal width="100%" duration={0.3}>
          <div className="mt-4 text-center text-sm">{footer}</div>
        </BoxReveal>
      )}
    </form>
  );
});

function SubmitButton({ children, pending }: { children: ReactNode; pending: boolean }) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="group/btn relative block h-11 w-full rounded-lg bg-ink font-medium text-white shadow-[0px_1px_0px_0px_#ffffff40_inset,0px_-1px_0px_0px_#ffffff40_inset] transition hover:cursor-pointer hover:bg-slate-800 active:scale-[0.99] disabled:opacity-70"
    >
      {pending ? 'A processar…' : <>{children} &rarr;</>}
      <BottomGradient />
    </button>
  );
}

const BottomGradient = () => (
  <>
    <span className="absolute inset-x-0 -bottom-px block h-px w-full bg-gradient-to-r from-transparent via-brivon-orange to-transparent opacity-0 transition duration-500 group-hover/btn:opacity-100" />
    <span className="absolute inset-x-10 -bottom-px mx-auto block h-px w-1/2 bg-gradient-to-r from-transparent via-brivon-blue to-transparent opacity-0 blur-sm transition duration-500 group-hover/btn:opacity-100" />
  </>
);

// ==================== Label ====================

const Label = memo(function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn('text-sm leading-none font-medium text-slate-700 peer-disabled:cursor-not-allowed peer-disabled:opacity-70', className)}
      {...props}
    />
  );
});

export { Input, BoxReveal, Ripple, OrbitingCircles, TechOrbitDisplay, AnimatedForm, Label, BottomGradient };
