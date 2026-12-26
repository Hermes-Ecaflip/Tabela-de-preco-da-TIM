import re
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class JogoEscondidoTests(unittest.TestCase):
    def test_carrega_depois_do_site_e_com_versao(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertRegex(html, r'src="jogo\.js\?v=[0-9a-f]{12}"')
        self.assertLess(html.index('src="script.js'), html.index('src="jogo.js'))

    def test_nao_aparece_no_html(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertNotIn("Caça-Sinal", html)

    def test_nao_deixa_atalho_na_pagina(self):
        script = (ROOT / "jogo.js").read_text(encoding="utf-8")
        self.assertNotIn("footer", script)
        self.assertEqual(script.count("document.body.append"), 1)   # só a janela do jogo

    def test_codigo_guardado_so_como_numero(self):
        script = (ROOT / "jogo.js").read_text(encoding="utf-8")
        self.assertTrue(re.search(r"HASH_DO_CODIGO = 0x[0-9a-f]{8};", script))

    @unittest.skipUnless(shutil.which("node"), "node não está instalado")
    def test_regras_do_jogo(self):
        saida = subprocess.run(["node", str(ROOT / "tests" / "jogo.test.js")], capture_output=True, text=True, timeout=60)
        self.assertEqual(saida.returncode, 0, saida.stderr)


if __name__ == "__main__":
    unittest.main()
