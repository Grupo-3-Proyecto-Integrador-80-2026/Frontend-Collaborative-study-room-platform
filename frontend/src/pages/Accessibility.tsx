import { Link } from 'react-router-dom';
import { Accessibility as AccessibilityIcon, ExternalLink } from 'lucide-react';
import { APP_NAME } from '../components/layout/AppHeader';

/** Fecha de la última revisión de accesibilidad; se actualiza con cada revisión. */
const REVIEWED_ON = '18 de diciembre de 2026';
const REPORT_URL = 'https://github.com/Grupo-3-Proyecto-Integrador-80-2026/Frontend-Collaborative-study-room-platform/issues/new';

const MEASURES = [
  'Todas las funciones se pueden usar solo con el teclado, con el foco siempre visible y sin trampas de foco. El enlace «Saltar al contenido principal» es lo primero de cada página.',
  'Cada página tiene un título propio, encabezados en orden y regiones marcadas (encabezado, navegación, contenido y pie de página).',
  'Los botones de micrófono, cámara y pantalla compartida anuncian su nombre y su estado (por ejemplo, «Silenciado, pulsar para activar micrófono»).',
  'En la sala, el lector de pantalla anuncia los mensajes nuevos del chat, quién entra o sale, los cambios de micrófono y cámara, y quién empieza a presentar, sin mover el foco.',
  'Los errores de los formularios se anuncian y explican cómo corregirlos. Los avisos de carga, éxito y error también se anuncian.',
  'Para entrar no hay acertijos ni códigos que transcribir: se puede pegar la contraseña, usar un gestor de contraseñas o entrar con Google.',
  'El texto y los controles cumplen el contraste mínimo de WCAG 2.2 AA. Los controles cumplen el tamaño mínimo de WCAG 2.2 y los principales miden al menos 44 × 44 píxeles.',
  'El diseño se adapta desde 320 píxeles de ancho y con zoom de hasta 200 % sin perder contenido ni funciones.',
  'Las animaciones se desactivan si el sistema tiene activada la opción de reducir el movimiento.',
  'Los avisos que se cierran solos esperan mientras el puntero o el foco están sobre ellos. Al pedir salir de una sala, el lector anuncia que la salida es automática a los 2 minutos y avisa cuando quedan 30 segundos; «Seguir en la sala» la cancela.',
];

const LIMITATIONS = [
  {
    title: 'Video de los participantes sin subtítulos',
    text: 'El audio y el video de la sala se transmiten en vivo entre estudiantes y no se subtitulan. El chat de la sala está disponible para quien prefiera escribir.',
  },
  {
    title: 'Compartir pantalla en celulares',
    text: 'Los navegadores de celular no permiten compartir la pantalla. En ese caso el botón aparece como «No disponible» y explica que hay que usar un computador.',
  },
  {
    title: 'Audio de la pestaña y salida de audio',
    text: 'Compartir el audio de una pestaña depende del navegador: funciona en Chrome y Edge. Si el navegador no permite elegir por dónde suena el audio, esa opción no aparece.',
  },
  {
    title: 'Contenido que comparten los participantes',
    text: `La pantalla que comparte un participante es una imagen en vivo: ${APP_NAME} no puede hacer accesible su contenido. Recomendamos describir en voz alta lo que se presenta.`,
  },
];

const heading = 'text-lg sm:text-xl font-bold text-slate-900 tracking-tight mb-3';
const card = 'bg-white rounded-2xl border border-slate-200 p-5 sm:p-7 shadow-sm';

export default function Accessibility() {
  return (
    <article aria-labelledby="accessibility-title" className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
      <header className="flex items-start gap-4">
        <span className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0" aria-hidden="true">
          <AccessibilityIcon className="w-6 h-6" />
        </span>
        <div>
          <h1 id="accessibility-title" className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight [text-wrap:balance]">
            Declaración de accesibilidad
          </h1>
          <p className="mt-1 text-sm text-slate-600">Última revisión: {REVIEWED_ON}</p>
        </div>
      </header>

      <section aria-labelledby="commitment" className={card}>
        <h2 id="commitment" className={heading}>Nuestro compromiso</h2>
        <p className="text-sm sm:text-base text-slate-700 leading-relaxed [text-wrap:pretty]">
          {APP_NAME} es una plataforma de salas de estudio colaborativas para estudiantes universitarios. Queremos que
          cualquier estudiante, incluidas las personas que usan lector de pantalla, solo teclado o ampliación, pueda
          registrarse, crear o unirse a una sala, chatear, usar audio y video y compartir pantalla en igualdad de condiciones.
        </p>
      </section>

      <section aria-labelledby="status" className={card}>
        <h2 id="status" className={heading}>Estado de cumplimiento</h2>
        <p className="text-sm sm:text-base text-slate-700 leading-relaxed [text-wrap:pretty]">
          Tomamos como referencia las{' '}
          <a href="https://www.w3.org/TR/WCAG22/" className="font-semibold text-indigo-700 underline underline-offset-2 hover:text-indigo-800">
            Pautas de Accesibilidad para el Contenido Web (WCAG) 2.2
          </a>, nivel AA. {APP_NAME} es <strong>parcialmente conforme</strong> con ese nivel: cumple los criterios A y AA
          en sus pantallas, con las excepciones descritas en «Limitaciones conocidas».
        </p>
      </section>

      <section aria-labelledby="measures" className={card}>
        <h2 id="measures" className={heading}>Qué hicimos para que sea accesible</h2>
        <ul className="space-y-2.5 text-sm sm:text-base text-slate-700 leading-relaxed list-disc pl-5 marker:text-indigo-600">
          {MEASURES.map(item => <li key={item} className="[text-wrap:pretty]">{item}</li>)}
        </ul>
      </section>

      <section aria-labelledby="limitations" className={card}>
        <h2 id="limitations" className={heading}>Limitaciones conocidas</h2>
        <dl className="space-y-4">
          {LIMITATIONS.map(item => (
            <div key={item.title}>
              <dt className="text-sm sm:text-base font-semibold text-slate-900">{item.title}</dt>
              <dd className="mt-1 text-sm sm:text-base text-slate-700 leading-relaxed [text-wrap:pretty]">{item.text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="evaluation" className={card}>
        <h2 id="evaluation" className={heading}>Cómo lo evaluamos</h2>
        <ul className="space-y-2.5 text-sm sm:text-base text-slate-700 leading-relaxed list-disc pl-5 marker:text-indigo-600">
          <li className="[text-wrap:pretty]">Revisión automática con Lighthouse y axe-core de cada pantalla, en computador y en celular.</li>
          <li className="[text-wrap:pretty]">Recorrido de las tareas principales solo con teclado y con el lector de pantalla NVDA, a cargo del rol de QA y accesibilidad del equipo.</li>
          <li className="[text-wrap:pretty]">Pruebas automáticas de foco visible y no tapado, tamaño de los controles, reflujo a 320 píxeles y anuncios de la sala.</li>
          <li className="[text-wrap:pretty]">Revisión de los criterios A y AA de WCAG 2.2, incluidos los nuevos de esa versión (foco no oculto, tamaño de los objetivos y autenticación accesible).</li>
        </ul>
        <p className="mt-4 text-sm text-slate-600 [text-wrap:pretty]">
          Navegadores y tecnologías con los que se probó: Chrome en computador y en Android, y el lector de pantalla NVDA
          en Windows.
        </p>
      </section>

      <section aria-labelledby="feedback" className={card}>
        <h2 id="feedback" className={heading}>¿Encontraste una barrera?</h2>
        <p className="text-sm sm:text-base text-slate-700 leading-relaxed [text-wrap:pretty]">
          Cuéntanos qué intentabas hacer, en qué página y con qué navegador o lector de pantalla. Revisamos cada reporte
          y lo tenemos en cuenta para las siguientes versiones.
        </p>
        <a href={REPORT_URL} target="_blank" rel="noreferrer"
          className="mt-4 min-h-12 inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm transition-colors">
          Reportar un problema de accesibilidad
          <ExternalLink className="w-4 h-4" aria-hidden="true" />
          <span className="sr-only">(se abre en una pestaña nueva)</span>
        </a>
      </section>

      <p className="text-sm text-slate-600">
        <Link to="/" className="min-h-11 inline-flex items-center font-semibold text-indigo-700 hover:text-indigo-800 underline underline-offset-2">
          Volver al inicio
        </Link>
      </p>
    </article>
  );
}
