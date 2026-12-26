import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PREFIXO = ':root[data-season="ano-novo"]'


class TemaAnoNovoTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = (ROOT / "index.html").read_text(encoding="utf-8")
        cls.css = (ROOT / "style.css").read_text(encoding="utf-8")
        cls.script = (ROOT / "script.js").read_text(encoding="utf-8")
        cls.bloco = cls.css.split("TEMPORADA DE ANO NOVO", 1)[1].split("Correções de usabilidade mobile", 1)[0]
        cls.bloco = re.sub(r"/\*.*?\*/", "", "/*" + cls.bloco + "*/", flags=re.DOTALL)

    def test_temporada_definida_antes_da_pintura(self):
        head = self.html.split("</head>")[0]
        self.assertIn("get('anonovo')", head)
        self.assertIn("day <= 25 ? 'natal' : 'ano-novo'", head)

    def test_decoracao_nao_e_lida_por_leitor_de_tela(self):
        for classe in ("ny-sky", "ny-header"):
            self.assertRegex(self.html, rf'class="{classe}" aria-hidden="true"')

    def test_estilos_ficam_restritos_a_temporada(self):
        livres = {".ny-sky", ".ny-header", ".ny-countdown", ".ny-greeting", ".ny-defs"}
        for seletor in re.findall(r"^\s*([^@/\s}*][^{}]*)\{", self.bloco, flags=re.MULTILINE):
            if re.match(r"^(from|to|\d)", seletor):   # etapas de @keyframes
                continue
            for parte in (p.strip() for p in seletor.split(",")):
                if parte in livres:
                    continue
                self.assertTrue(parte.startswith(PREFIXO), parte)

    def test_nao_altera_a_logo(self):
        self.assertNotIn(".brand-logo", self.bloco)
        self.assertIn('<span class="brand-logo-bars" aria-hidden="true">', self.html)

    def test_ha_suporte_a_menos_movimento(self):
        self.assertIn("@media (prefers-reduced-motion: reduce)", self.bloco)

    def test_contagem_calcula_o_ano(self):
        self.assertIn('id="newYearCountdown"', self.html)
        funcao = self.script.split("function newYearMessage", 1)[1].split("function renderNewYearCountdown", 1)[0]
        self.assertNotRegex(funcao, r"\b20\d\d\b")


if __name__ == "__main__":
    unittest.main()
