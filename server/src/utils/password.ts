import bcrypt from 'bcrypt'

export const hashPassword = (plain: string, rounds: number): Promise<string> => bcrypt.hash(plain, rounds)

// Hash malformado no banco conta como senha errada, nunca como erro 500.
export const verifyPassword = async (plain: string, hash: string): Promise<boolean> => {
    try {
        return await bcrypt.compare(plain, hash)
    } catch {
        return false
    }
}
