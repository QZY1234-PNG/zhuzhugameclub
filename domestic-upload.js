const DOMESTIC_UPLOAD_ENDPOINT='https://zhuzhuclub.com/club-upload/upload.php';
async function domesticImageRequest({key,image,check=false}) {
  if(!/^[a-f0-9]{64}$/i.test(key||''))throw Error('请填写配置页面生成的国内图片上传口令');
  const form=new FormData();
  if(check)form.append('action','check');
  else {
    const match=/^data:image\/(?:jpeg|png|webp|gif);base64,([\s\S]+)$/.exec(image||'');
    if(!match)throw Error('国内上传支持 JPG、PNG、WebP、GIF，请重新上传图片（不支持 SVG）');
    const bytes=Uint8Array.from(atob(match[1]),c=>c.charCodeAt(0));
    if(bytes.length>5*1024*1024)throw Error('图片超过 5MB，请压缩后重新上传');
    const mime=image.slice(5,image.indexOf(';'));
    form.append('image',new Blob([bytes],{type:mime}),'image');
  }
  let response;
  try{response=await fetch(DOMESTIC_UPLOAD_ENDPOINT,{method:'POST',headers:{'X-Upload-Key':key},body:form,signal:AbortSignal.timeout(90000),credentials:'omit',redirect:'error'})}
  catch{throw Error('无法连接国内上传接口，请确认已部署接口并允许 GitHub 后台访问')}
  const data=await response.json().catch(()=>({error:'接口未返回 JSON，请检查主机 PHP 设置'}));
  if(!response.ok)throw Error(data.error||'国内图片上传失败');
  if(check){if(data.ok!==true)throw Error('上传接口响应不正确');return true}
  if(!/^https:\/\/zhuzhuclub\.com\/club-images\/[a-f0-9]{64}\.(?:jpg|png|webp|gif)$/.test(data.url||''))throw Error('上传接口返回的图片地址不正确');
  return data.url;
}
