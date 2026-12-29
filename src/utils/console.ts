// Webpack defines this in the extension builds.
declare const BACKGROUND: boolean;

type ConsoleMethod = (...data: unknown[]) => void;

interface Logger {
  log: ConsoleMethod;
  error: ConsoleMethod;
  info: ConsoleMethod;
  debug: ConsoleMethod;
}

export interface ModuleLogger extends Logger {
  m: (name: unknown, color?: string) => ModuleLogger;
}

interface LogBlock {
  name: unknown;
  style: string;
}

const isBackground = typeof BACKGROUND !== 'undefined' && BACKGROUND === true;
const defaultPrefix = isBackground ? 'MAL-Sync-BG' : 'MAL-Sync';
const modulePrefix = isBackground ? 'MB' : 'M';

function bindConsole(label: string, ...moduleStyles: string[]): Logger {
  return {
    log: console.log.bind(
      console,
      label,
      'background-color: #2e51a2; color: white; padding: 2px 10px; border-radius: 3px;',
      ...moduleStyles,
    ),
    error: console.error.bind(
      console,
      label,
      'background-color: #8f0000; color: white; padding: 2px 10px; border-radius: 3px;',
      ...moduleStyles,
    ),
    info: console.info.bind(
      console,
      label,
      'background-color: wheat; color: black; padding: 2px 10px; border-radius: 3px;',
      ...moduleStyles,
    ),
    debug: console.debug.bind(
      console,
      label,
      'background-color: steelblue; color: black; padding: 2px 10px; border-radius: 3px;',
      ...moduleStyles,
    ),
  };
}

const { log, error, info, debug } = bindConsole(`%c${defaultPrefix}`);
export { log, error, info, debug };

function stringToColor(name: unknown) {
  if (!name) return '#ffffff';
  // eslint-disable-next-line @typescript-eslint/no-base-to-string
  const text = String(name);
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    // eslint-disable-next-line no-bitwise
    hash = text.charCodeAt(i) + ((hash << 5) - hash);
  }
  let color = '#';
  for (let i = 0; i < 3; i++) {
    // eslint-disable-next-line no-bitwise
    const value = (hash >> (i * 8)) & 0xff;
    color += `00${value.toString(16)}`.slice(-2);
  }
  return color;
}

function getColorByBgColor(bgColor: string) {
  return parseInt(bgColor.replace('#', ''), 16) > 0xffffff / 2 ? '#000' : '#fff';
}

export function m(name: unknown, color = '', blocks: LogBlock[] = []): ModuleLogger {
  const backgroundColor = color || stringToColor(name);
  const fontColor = backgroundColor[0] === '#' ? getColorByBgColor(backgroundColor) : 'white';
  const style = `background-color: ${backgroundColor}; color: ${fontColor}; padding: 2px 10px; border-radius: 3px; margin-left: -5px; border-left: 1px solid white;`;
  blocks.push({ name, style });

  const moduleText = blocks.reduce(
    // Keep template-literal coercion for arbitrary names, including caught errors.
    // eslint-disable-next-line @typescript-eslint/restrict-template-expressions
    (sum, block) => `${sum}%c${block.name}`,
    '',
  );
  const moduleStyles = blocks.map(block => block.style);

  return {
    m: (childName, childColor) => m(childName, childColor, [...blocks]),
    ...bindConsole(`%c${modulePrefix} ${moduleText}`, ...moduleStyles),
  };
}
