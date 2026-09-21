/**
 * The single seam between functions/ and shared/.
 *
 * Everything under functions/src imports schemas, types and shared pure
 * helpers from here, never with its own relative path out of the directory:
 * the emitted commonjs keeps whatever path is written here, so one file
 * carrying the hop means one file to fix if the output layout ever moves.
 */
export * from '../../shared'
