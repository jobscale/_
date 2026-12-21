#!/usr/bin/env bash
set -eu

# 中間証明書を利用した相互TLS証明書の生成スクリプト
DIR=JsxJp
mkdir -p $DIR

# ルート証明書を生成
generate_rootCA() {
  if [ -f "$DIR/rootCA.key" ]; then
    echo "Error: rootCA.key already exists. Aborting to prevent overwrite."
    exit 1
  fi

  # ECC鍵 (NIST P-256) を生成
  openssl ecparam -name prime256v1 -genkey -noout -out $DIR/rootCA.key

  # ルート証明書の設定ファイル
  cat <<EOF > $DIR/rootCA.cnf
[ req ]
default_bits       = 256
distinguished_name = req_distinguished_name
x509_extensions    = v3_ca
prompt             = no

[ req_distinguished_name ]
C  = JP
ST = Osaka
L  = Osaka
O  = Develop
CN = JSXJP ROOT CA

[ v3_ca ]
subjectKeyIdentifier   = hash
authorityKeyIdentifier = keyid:always,issuer:always
basicConstraints       = critical, CA:true
keyUsage               = critical, keyCertSign, cRLSign
EOF

  # ルート証明書を生成
  openssl req -x509 -new -key $DIR/rootCA.key -sha256 -days 8000 -config $DIR/rootCA.cnf -out $DIR/rootCA.pem -set_serial 0x2070000000000

  # 確認
  openssl x509 -in $DIR/rootCA.pem -text -noout
}

# 中間証明書を生成
generate_intermediateCA() {
  # 中間証明書用ECC鍵を生成
  if [ -f "$DIR/intermediateCA.key" ]; then
    echo "Error: intermediateCA.key already exists. Aborting to prevent overwrite."
    exit 1
  fi
  openssl ecparam -name prime256v1 -genkey -noout -out $DIR/intermediateCA.key

  # 中間証明書の設定ファイル
  cat <<EOF > $DIR/intermediateCA.cnf
[ req ]
default_bits       = 256
distinguished_name = req_distinguished_name
x509_extensions    = v3_ca
prompt             = no

[ req_distinguished_name ]
C  = JP
ST = Osaka
L  = Osaka
O  = Develop
CN = JSXJP INTERMEDIATE CA

[ v3_ca ]
subjectKeyIdentifier   = hash
authorityKeyIdentifier = keyid,issuer
basicConstraints       = critical, CA:true, pathlen:0
keyUsage               = critical, keyCertSign, cRLSign
EOF

  # 中間証明書の REQUEST を作成
  openssl req -new -key $DIR/intermediateCA.key -config $DIR/intermediateCA.cnf -out $DIR/intermediateCA.csr

  # 中間証明書をルート証明書で署名
  openssl x509 -req -in $DIR/intermediateCA.csr -CA $DIR/rootCA.pem -CAkey $DIR/rootCA.key -sha256 -days 8000 \
    -set_serial 0x2071000000000 -extfile $DIR/intermediateCA.cnf -extensions v3_ca -out $DIR/intermediateCA.pem

  # CSR は key から発行されるので不要
  rm $DIR/intermediateCA.csr

  # 確認
  openssl x509 -in $DIR/intermediateCA.pem -text -noout

  # 証明書チェーンを作成
  cat $DIR/intermediateCA.pem $DIR/rootCA.pem > $DIR/chainCA.pem
}

# クライアント証明書を生成
generate_client_cert() {
  serialNumber=$1

  # クライアント用 ECC 鍵を生成
  openssl ecparam -name prime256v1 -genkey -noout -out $DIR/client-${serialNumber}.key

  # クライアント REQUEST を作成
  openssl req -new -key $DIR/client-${serialNumber}.key -out $DIR/client-${serialNumber}.csr -subj "/C=JP/ST=Osaka/L=Osaka/O=Develop/CN=0x${serialNumber}"

  # クライアント証明書用の拡張定義
  cat <<EOF > $DIR/client-${serialNumber}.ext
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature
extendedKeyUsage = clientAuth
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid,issuer
EOF

  # クライアント証明書を中間証明書で署名
  openssl x509 -req -in $DIR/client-${serialNumber}.csr -CA $DIR/intermediateCA.pem -CAkey $DIR/intermediateCA.key \
    -extfile $DIR/client-${serialNumber}.ext \
    -sha256 -days 8000 -set_serial 0x${serialNumber} -out $DIR/client-${serialNumber}.pem

  # CSR は key から発行されるので不要
  rm $DIR/client-${serialNumber}.csr
  rm $DIR/client-${serialNumber}.ext

  # 確認
  openssl x509 -in $DIR/client-${serialNumber}.pem -text -noout

  # 相互TLS検証
  openssl verify -CAfile $DIR/chainCA.pem $DIR/client-${serialNumber}.pem

  # ブラウザ用に PKCS#12 形式に変換
  openssl pkcs12 -export -legacy \
    -inkey $DIR/client-${serialNumber}.key -in $DIR/client-${serialNumber}.pem \
    -certfile $DIR/chainCA.pem -out $DIR/client-${serialNumber}.p12

  # 生成物
  ls -l $DIR/client-${serialNumber}.*
}

# 実行（CA は各所に登録しているから上書きしないように！）
# generate_rootCA
# generate_intermediateCA
generate_client_cert 0009d3c3b59d1061
generate_client_cert 0009d3c3b59d1062
generate_client_cert 0009d3c3b59d1063
generate_client_cert 0009d3c3b59d1064
