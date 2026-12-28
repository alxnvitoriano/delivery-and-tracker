// Cria um administrador direto no banco. Não existe rota pública para isso:
// o primeiro ADMIN nasce aqui, e os seguintes podem ser criados por um ADMIN
// em POST /api/users/admins.
//
// Uso:
//   npm run create-admin -- --name "Fulano" --email admin@exemplo.com
// A senha é pedida no terminal sem aparecer na tela (ou lida de ADMIN_PASSWORD).
import { parseArgs } from 'node:util'
import { loadConfig } from '../src/config/env.js'
import { prisma } from '../src/db.js'
import { AppError } from '../src/errors/AppError.js'
import { createPrismaRepositories } from '../src/repositories/index.js'
import { UserService } from '../src/services/UserService.js'
import { systemClock } from '../src/utils/clock.js'
import { validateCreateAdmin } from '../src/validators/user.validator.js'

async function main(): Promise<void> {
    const { values } = parseArgs({
        options: { name: { type: 'string' }, email: { type: 'string' } },
    })

    const password = process.env.ADMIN_PASSWORD ?? (await askNewPassword())
    // mesma validação da rota: nome, e-mail e política de senha
    const input = validateCreateAdmin({ name: values.name, email: values.email, password })

    const config = loadConfig()
    const repositories = createPrismaRepositories(prisma)
    const userService = new UserService({
        users: repositories.users,
        refreshTokens: repositories.refreshTokens,
        stores: repositories.store,
        orders: repositories.orders,
        auth: config.auth,
        clock: systemClock,
    })

    const admin = await userService.createAdmin(input)
    console.log(`Administrador criado: ${admin.name} <${admin.email}>`)
}

async function askNewPassword(): Promise<string> {
    const password = await promptHidden('Senha do administrador: ')
    const confirmation = await promptHidden('Confirme a senha: ')
    if (password !== confirmation) throw new Error('As senhas não conferem.')
    return password
}

// Lê uma linha do terminal sem ecoar os caracteres.
function promptHidden(question: string): Promise<string> {
    const { stdin, stdout } = process
    if (!stdin.isTTY) {
        return Promise.reject(new Error('Defina ADMIN_PASSWORD ou rode o comando em um terminal interativo.'))
    }

    return new Promise((resolve, reject) => {
        let value = ''
        const finish = (callback: () => void) => {
            stdin.off('data', onData)
            stdin.setRawMode(false)
            stdin.pause()
            stdout.write('\n')
            callback()
        }
        const onData = (chunk: string) => {
            for (const char of chunk) {
                if (char === '\r' || char === '\n') return finish(() => resolve(value))
                if (char === '\u0003') return finish(() => reject(new Error('Cancelado.')))
                if (char === '\u007f' || char === '\b') value = value.slice(0, -1)
                else value += char
            }
        }

        stdout.write(question)
        stdin.setRawMode(true)
        stdin.setEncoding('utf8')
        stdin.resume()
        stdin.on('data', onData)
    })
}

main()
    .catch((error: unknown) => {
        if (error instanceof AppError) {
            console.error(`Erro: ${error.message}`)
            if (error.details) console.error(error.details)
        } else {
            console.error(error instanceof Error ? `Erro: ${error.message}` : error)
        }
        process.exitCode = 1
    })
    .finally(() => prisma.$disconnect())
