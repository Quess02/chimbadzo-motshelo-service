$('.selectStatus').on('change',(e)=>{
    //e.preventDefault();
    var tickStatus=document.getElementById('tickStatus');
    var status=document.getElementById('status').value;
    var form=$('.ajaxForm')
    var action = form.attr('action');
    //check this out
    $.ajax({
        url:action,
        type:'GET',
        data:{status:status},
        beforeSend:function() {
            tickStatus.innerText='Loading...'
        },
        success:(d)=>{
          //data=JSON.parse(data)
          if (d.status=='cancelled') {
            tickStatus.innerHTML=`<div  class="mt-1 w-2/4  py-1 px-4 text-center text-xs font-medium text-gray-900 focus:outline-none bg-red-200 text-red-500 rounded-lg"> ${d.status}</div>`
          }else if(d.status=='completed'){
            tickStatus.innerHTML=`<div  class="mt-1 w-2/4  py-1 px-4 text-center text-xs font-medium text-gray-900 focus:outline-none bg-green-200 text-green-500 rounded-lg"> ${d.status}</div>`
          }else{
            tickStatus.innerHTML=`
            <div class="mt-1 py-1">
                <form class="ajaxForm" action="/tickets/edit_status/<%= ticket[0]._id %>" method="get">
                    <select id="status" class="selectStatus w-full md:w-auto flex items-center justify-center py-1 px-4 text-sm font-medium text-blue-900 focus:outline-none bg-white rounded-lg border border-gray-200 hover:bg-gray-100 hover:text-primary-700 ">
                        <option class="block py-2 px-4 text-sm text-blue-900" value="">${d.status} </option>
                        <option class="block py-2 px-4 text-sm text-blue-900" value="cancelled">cancel</option>
                    </select>
                </form> 
            </div>
            `
          }
         
         // tickStatus.innerText=data.status
        },
        error:function(){
            console.log('error occured');
        }
    });
})
       
        



