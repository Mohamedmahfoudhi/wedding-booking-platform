// pg ships no type declarations here; type just the two settings we touch.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { defaults, types } = require('pg') as {
  defaults: { parseInputDatesAsUTC?: boolean };
  types: { setTypeParser(oid: number, parse: (value: string) => unknown): void };
};

/**
 * All our columns are `timestamp without time zone`, holding UTC wall-clock
 * values (Postgres fills defaults with now() in a UTC session). By default the
 * pg driver reads and writes such values in the Node process's own time zone,
 * so a server running in Africa/Tunis showed every createdAt an hour early.
 * Pin both directions to UTC so the result doesn't depend on the host's TZ.
 *
 * Import this before anything opens a database connection.
 */
const TIMESTAMP_WITHOUT_TIME_ZONE = 1114;

types.setTypeParser(TIMESTAMP_WITHOUT_TIME_ZONE, (value: string) =>
  new Date(`${value.replace(' ', 'T')}Z`),
);
defaults.parseInputDatesAsUTC = true;
