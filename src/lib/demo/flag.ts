/**
 * The whole app is a demo for showing people: real data where there is some, sample data everywhere else, and nothing
 * anyone does reaches the real database. Before the store uses it for real work this must be false: every page then
 * reads and saves real data only.
 */
const DEMO: boolean = true;

export const isDemo = () => DEMO;

/** A saved file with sample data in it says so in its name. */
export const demoName = (filename: string) => (DEMO ? `DEMO-${filename}` : filename);
