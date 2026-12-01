// The pseudo rule, as the server checks it (account.pseudoRe): checked here only to enable « Enregistrer ».

const LETTERS = 'a-zA-Zàâäçéèêëîïôöùûüÿæœ' + 'ÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸÆŒ'
const PSEUDO = new RegExp(`^[${LETTERS}0-9]{3,20}$`)

/** The rule, under the field (same words as the server's refusal). */
export const PSEUDO_RULE = '3 à 20 lettres ou chiffres'

export const validPseudo = (pseudo: string) => PSEUDO.test(pseudo)
