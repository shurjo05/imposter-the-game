export class CompetitiveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CompetitiveError';
  }
}
