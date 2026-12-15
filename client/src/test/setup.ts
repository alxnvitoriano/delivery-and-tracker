import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// sem os globais do Vitest, a Testing Library não desmonta sozinha entre os testes
afterEach(cleanup)
