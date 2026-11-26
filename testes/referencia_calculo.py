# REFERENCIA de leitura das regras (Python). NAO e o produto: serve de gabarito para o motor em JavaScript.
# Rodar com python3 testes/referencia_calculo.py para conferir o gabarito da amostra.
import json, re, unicodedata, datetime as dt, collections
from pathlib import Path
D = dt.date
def pdate(v):
    if v in (None, "", 0): return None
    if isinstance(v, dt.datetime): return v.date()
    if isinstance(v, dt.date): return v
    m = re.match(r"^\s*(\d{2})/(\d{2})/(\d{4})", str(v)); return D(int(m.group(3)), int(m.group(2)), int(m.group(1)))
def nn(s):
    s = unicodedata.normalize("NFD", str(s or "")).encode("ascii", "ignore").decode().upper()
    return re.sub(r"\s+", " ", re.sub(r"[^A-Z0-9]", " ", s)).strip()
c = lambda v: round((v or 0) * 100)
def toks(s): return {(t.lstrip("0") or "0") for t in re.sub(r"[^0-9A-Za-zÀ-ÿ]", " ", str(s or "")).split() if t.isdigit()}
def calc(N, R, ref, ignorar_escopo=False):
    docs = collections.OrderedDict()
    for r in N:
        if r["id_documento"] not in (None, ""): docs.setdefault(r["id_documento"], r)
    lidas = len(R)
    if not ignorar_escopo: R = [q for q in R if nn(q["Tipo_Documento"]) in ("DANFE", "CARTAO DE CREDITO")]
    ff = lambda d, q: q["Codigo_Filial_Requisicao"] == d["codigo_filial"] and q["Codigo_Pessoa"] == d["codigo_pessoa"]
    cands, alerta = {}, {}
    for i, d in docs.items():
        cands[i] = []
        for q in R:
            a = str(d["numero"]) in toks(q["Observacao"])
            b = ff(d, q) and abs(c(d["valor_total"]) - c(q["Valor"])) <= 1 and pdate(q["Data_Emissao"]) == pdate(d["data_emissao"])
            if (a and ff(d, q)) or b: cands[i].append(q["Nro_Requisicao"])
            elif a: alerta.setdefault(i, []).append(q["Nro_Requisicao"])
    uso = collections.defaultdict(set)
    for i, cl in cands.items():
        for n in cl: uso[n].add(i)
    req = {q["Nro_Requisicao"]: q for q in R}
    st, motivo, vinc, rev = {}, collections.defaultdict(list), set(), set()
    for i, d in docs.items():
        cl = cands[i]
        if not d["codigo_pessoa"]: motivo[i].append("fornecedor_sem_cadastro")
        if i in alerta: motivo[i].append("citacao_incompativel"); rev.update(alerta[i])
        if len(cl) > 1: motivo[i].append("mais_de_uma")
        if len(cl) == 1 and len(uso[cl[0]]) > 1: motivo[i].append("compartilhada")
        if motivo[i]: st[i] = "REVISAR"; rev.update(cl)
        elif not cl: st[i] = "SEM"
        else:
            vinc.add(cl[0]); st[i] = "CONCILIADO" if abs(c(d["valor_total"]) - c(req[cl[0]]["Valor"])) <= 1 else "DIVERGENCIA"
    for i, d in docs.items():
        if st[i] != "SEM" or not nn(d["nome_pessoa"]): continue
        par = [q["Nro_Requisicao"] for q in R if q["Nro_Requisicao"] not in vinc and nn(q["Nome_Pessoa"]) == nn(d["nome_pessoa"]) and abs(c(d["valor_total"]) - c(q["Valor"])) <= 1]
        if par: st[i] = "REVISAR"; motivo[i].append("possivel_par"); rev.update(par)
    ids = lambda s: sorted(i for i in docs if st[i] == s)
    V = {i: pdate(d["data_vencimento"]) for i, d in docs.items()}
    dias = {i: (ref - pdate(d["data_emissao"])).days for i, d in docs.items()}
    return dict(
        linhas_notas=len(N), documentos=len(docs), valor_total_centavos=sum(c(d["valor_total"]) for d in docs.values()),
        requisicoes_lidas=lidas, requisicoes_no_escopo=len(R),
        conciliado=ids("CONCILIADO"), divergencia=ids("DIVERGENCIA"), revisar=ids("REVISAR"), sem_requisicao=ids("SEM"),
        motivos={str(i): m for i, m in motivo.items() if m},
        req_vinculadas=sorted(vinc), req_em_revisao=sorted(n for n in req if n in rev and n not in vinc), req_sem_nota=sorted(n for n in req if n not in rev and n not in vinc),
        sem_vencimento=sorted(i for i in docs if not V[i]), criticos=sorted(i for i in docs if not V[i] and dias[i] > 5),
        vencidos=sorted(i for i in docs if V[i] and V[i] < ref), vence_hoje=sorted(i for i in docs if V[i] == ref),
        proximos_5=sorted(i for i in docs if V[i] and 0 < (V[i] - ref).days <= 5),
        agenda=[i for i, _ in sorted(((i, v) for i, v in V.items() if v and (v - ref).days <= 5), key=lambda x: (x[1], x[0]))],
        alerta_valor_zero=sorted(i for i, d in docs.items() if c(d["valor_total"]) == 0),
        documentos_por_filial={str(k): v for k, v in sorted(collections.Counter(d["codigo_filial"] for d in docs.values()).items())})

# ---------------- casos inventados ----------------
def nota(i, cp, nome, cf, nf, num, emi, venc, valor, classif="CONTAS A PAGAR", itens=1):
    return [dict(id_documento=i, codigo_pessoa=cp, nome_pessoa=nome, codigo_filial=cf, nome_filial=nf, numero=num, serie="1", data_emissao=emi, data_vencimento=venc,
                 valor_total=valor, natureza_operacao="VENDA DE MERCADORIA", classificacao=classif, cfop="5102", produto=f"PRODUTO INVENTADO {k+1}", codigo=f"P{i}{k+1}", ncm="00000000",
                 quantidade=1, unidade="UN", valor_unitario=round(valor / itens, 2)) for k in range(itens)]
def rq(n, cf, tipo, emi, cp, nome, valor, obs):
    return dict(Nro_Requisicao=n, Codigo_Filial_Requisicao=cf, codigo_filial_erp=0, Documento=None, Tipo_Documento=tipo, Data_Emissao=emi, Data_Vencimento="30/11/2026",
                Data_inclusao="13/11/2026 09:15", Data_Envio="13/11/2026 10:02", Codigo_Pessoa=cp, Nome_Pessoa=nome, Valor=valor, Processo=None, Forma_Pagto="BOLETO",
                Observacao=obs, Solicitante="SOLICITANTE INVENTADO", Departamento="DEPARTAMENTO INVENTADO")
NORTE, SUL, LESTE = "FILIAL NORTE", "FILIAL SUL", "FILIAL LESTE"
N = (nota(1001, 501, "FORNECEDOR DEMO 01", 10, NORTE, 123, "10/11/2026", "20/11/2026", 100.00, itens=2)
   + nota(1002, 502, "FORNECEDOR DEMO 02", 10, NORTE, 456, "01/11/2026", "10/11/2026", 250.00, itens=3)
   + nota(1003, 503, "FORNECEDOR DEMO 03", 20, SUL, 789, "05/11/2026", None, 300.00)
   + nota(1004, 0, None, 20, SUL, 321, "11/11/2026", None, 80.00)
   + nota(1005, 504, "FORNECEDOR DEMO 04", 10, NORTE, 654, "03/11/2026", "16/11/2026", 0)
   + nota(1006, 505, "Fornecedor Démo 05.", 30, LESTE, 987, "05/11/2026", "21/11/2026", 86.97)
   + nota(1007, 506, "FORNECEDOR DEMO 06", 30, LESTE, 111, "07/11/2026", "22/11/2026", 103.79)
   + nota(1008, 508, "FORNECEDOR DEMO 08", 10, NORTE, 222, "09/11/2026", "30/11/2026", 500.00)
   + nota(1009, 509, "FORNECEDOR DEMO 09", 20, SUL, 333, "08/11/2026", "01/12/2026", 70.00)
   + nota(1010, 509, "FORNECEDOR DEMO 09", 20, SUL, 334, "08/11/2026", "01/12/2026", 70.00)
   + nota(1011, 510, "FORNECEDOR DEMO 10", 10, NORTE, 1234, "12/11/2026", "15/12/2026", 999.00, classif="ADMINISTRATIVO"))
R = [rq(9001, 10, " Danfe ", "10/11/2026", 501, "FORNECEDOR DEMO 01", 100.00, "compra de paes"),
     rq(9002, 10, "cartao de credito", "02/11/2026", 502, "FORNECEDOR DEMO 02", 240.00, "NF 000456 material<br>limpeza"),
     rq(9003, 30, "DANFE", "05/11/2026", 599, "FORNECEDOR DEMO 99", 50.00, "ref. NF;789)"),
     rq(9004, 10, "DANFE", "03/11/2026", 504, "FORNECEDOR DEMO 04", 0, "nota complementar sem valor a pagar"),
     rq(9005, 30, "CARTÃO DE CRÉDITO", "07/11/2026", 505, "FORNECEDOR DEMO 05", 86.97, "cartazes"),
     rq(9006, 30, "CARTÃO DE CRÉDITO", "07/11/2026", 507, "FORNECEDOR DEMO 07", 103.79, "frete"),
     rq(9007, 10, "DANFE", "09/11/2026", 508, "FORNECEDOR DEMO 08", 500.00, "material eletrico"),
     rq(9008, 10, "DANFE", "09/11/2026", 508, "FORNECEDOR DEMO 08", 500.00, "material eletrico"),
     rq(9009, 20, "DANFE", "08/11/2026", 509, "FORNECEDOR DEMO 09", 70.00, "produtos de limpeza"),
     rq(9010, 10, "FATURA", "12/11/2026", 510, "FORNECEDOR DEMO 10", 999.00, "NF 1234"),
     rq(9011, 10, "DANFE", "12/11/2026", 501, "FORNECEDOR DEMO 01", 5.00, "pedido 1230 e 91234")]
REF = D(2026, 11, 16)
esperado = dict(
    linhas_notas=14, documentos=11, valor_total_centavos=255976, requisicoes_lidas=11, requisicoes_no_escopo=10,
    conciliado=[1001, 1005], divergencia=[1002], revisar=[1003, 1004, 1006, 1008, 1009, 1010], sem_requisicao=[1007, 1011],
    motivos={"1003": ["citacao_incompativel"], "1004": ["fornecedor_sem_cadastro"], "1006": ["possivel_par"], "1008": ["mais_de_uma"], "1009": ["compartilhada"], "1010": ["compartilhada"]},
    req_vinculadas=[9001, 9002, 9004], req_em_revisao=[9003, 9005, 9007, 9008, 9009], req_sem_nota=[9006, 9011],
    sem_vencimento=[1003, 1004], criticos=[1003], vencidos=[1002], vence_hoje=[1005], proximos_5=[1001, 1006], agenda=[1002, 1005, 1001, 1006],
    alerta_valor_zero=[1005], documentos_por_filial={"10": 5, "20": 4, "30": 2})
got = calc(N, R, REF)
dif = {k: (got[k], esperado[k]) for k in esperado if got[k] != esperado[k]}
print("CASOS INVENTADOS:", "OK" if not dif else f"DIVERGIU {dif}")
assert not dif

with Path(__file__).with_name("casos_inventados.json").open(encoding="utf-8") as arquivo:
    caso = json.load(arquivo)
assert calc(N, R, REF) == calc(caso["notas"], caso["requisicoes"], pdate(caso["data_referencia"])) == caso["esperado"] == esperado
print("GABARITO DA DEMO: OK")
