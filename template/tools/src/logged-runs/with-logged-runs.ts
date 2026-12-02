// Copied from mrzli/project-tooling by its sync. Edit it there.
import type { ArgumentsSubcommands, Command, FlagOption } from '@mrzli-jslib/cli';

// The --full flag of the logged commands, in the declaration of the program.
// Types of @mrzli-jslib/cli only, so that it is used by commands.ts and
// run-dev.ts, which load after the install.

// The flag that makes a logged run show the whole output on the terminal too.
const fullOption = {
  long: 'full',
  description: 'Also show the whole output on the terminal.',
} as const satisfies FlagOption;

// A program: a command with subcommands.
export interface Program extends Command {
  readonly arguments: ArgumentsSubcommands;
}

// The command with the --full flag added to its options.
type WithFullFlag<TCommand extends Command> = Omit<TCommand, 'options'> & {
  readonly options: TCommand['options'] & { readonly full: typeof fullOption };
};

// The subcommand with the flag when its name is one of the logged names.
type LoggedSubcommand<TCommand extends Command, TLogged extends string> = TCommand extends Command
  ? TCommand['name'] extends TLogged
    ? WithFullFlag<TCommand>
    : TCommand
  : never;

// The program whose subcommands named in TLogged have the flag, so that the
// values @mrzli-jslib/cli reads include full for them.
export type ProgramWithFull<TProgram extends Program, TLogged extends string> = Omit<
  TProgram,
  'arguments'
> & {
  readonly arguments: Omit<TProgram['arguments'], 'commands'> & {
    readonly commands: readonly LoggedSubcommand<
      TProgram['arguments']['commands'][number],
      TLogged
    >[];
  };
};

// The program with a --full flag added to each of its subcommands named in
// loggedCommands when full is true, and the program itself when it is false,
// for a project whose logged commands do not offer it. Declare the program and
// loggedCommands as const, so that the type of the values has the flag. A
// subcommand that declares an option named full already is replaced in it.
export function withLoggedRuns<
  const TProgram extends Program,
  const TLogged extends readonly string[],
>(
  program: TProgram,
  loggedCommands: TLogged,
  options: { readonly full: true },
): ProgramWithFull<TProgram, TLogged[number]>;
export function withLoggedRuns<const TProgram extends Program>(
  program: TProgram,
  loggedCommands: readonly string[],
  options: { readonly full: false },
): TProgram;
export function withLoggedRuns(
  program: Program,
  loggedCommands: readonly string[],
  { full }: { readonly full: boolean },
): Program {
  if (!full) {
    return program;
  }
  const commands = program.arguments.commands.map((command): Command =>
    loggedCommands.includes(command.name)
      ? { ...command, options: { ...command.options, full: fullOption } }
      : command,
  );
  return { ...program, arguments: { ...program.arguments, commands } };
}
