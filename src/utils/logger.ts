import chalk from 'chalk';

export const log = {
  info: (msg: string) => console.log(chalk.cyan('info'), msg),
  ok: (msg: string) => console.log(chalk.green('ok  '), msg),
  warn: (msg: string) => console.warn(chalk.yellow('warn'), msg),
  error: (msg: string) => console.error(chalk.red('err '), msg),
  step: (msg: string) => console.log(chalk.magenta('step'), msg),
};
