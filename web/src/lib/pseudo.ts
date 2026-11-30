// The pseudo rule, as the server checks it (account.pseudoRe): checked here only to enable « Enregistrer ».

const LETTERS = 'a-zA-Zàâäçéèêëîïôöùûüÿæœ' + 'ÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸÆŒ'
const PSEUDO = new RegExp(`^[${LETTERS}][${LETTERS}0-9._-]{2,19}$`)

/** The full rule, shown when a pseudo breaks it (same words as the server's refusal). */
export const PSEUDO_RULE = '3 à 20 lettres, chiffres, points, tirets ou soulignés, en commençant par une lettre'

export const validPseudo = (pseudo: string) => PSEUDO.test(pseudo)
